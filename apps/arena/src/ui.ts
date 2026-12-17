// Telas em HTML por cima do canvas: lobby, HUD por vaga, resultados. So le estado; manda pedidos ao servidor.
import type { ArenaMsg, ResultRow, RoomConfig, RoomState, SeriesState } from '@septower/shared/net';
import { effectBase, type CharacterId, type MatchSnapshot } from '@septower/shared/view';
import { CHARACTER_COLOR, effectVisual } from './look.js';
import { finishCountdown, HudFeedback } from './juice.js';
import { DIFFICULTIES, EPISODES, MAX_SEATS, MODES, ROSTER, matchRules, type DifficultyId, type EpisodeId, type ModeId, type ThemeId } from './shared.js';
import type { SeatScreen } from './scene.js';
import { finishHoldFor, secs, type CueTracker } from './cues.js';
import qrcode from 'qrcode-generator';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export const characterName = (id: CharacterId | null): string => (id ? ROSTER.find((c) => c.id === id)?.name ?? id : 'sem personagem');
const colorOf = (id: CharacterId | null): string => (id ? CHARACTER_COLOR[id] : '#8a8f98');

export interface UiHandlers {
  send(m: ArenaMsg): void;
  /** Clique no botao Iniciar (destrava o audio antes de mandar `start`). */
  onStart(): void;
  onAgain(): void;
}

/** Quem esta na sala e ainda escolhe: o servidor recusa o `start` (`not_ready`) enquanto houver alguem assim. */
export const choosing = (room: RoomState): string[] => room.seats.filter((s) => !s.bot && s.connected && !s.ready).map((s) => s.name);

/**
 * Iniciar so com gente na sala: 1+ jogador sentado ou 1+ bot pedido (bots sentam no `start`).
 * Sala vazia e 0 bots: o servidor responderia `no_seats`, entao o botao fica desligado.
 * Auditoria 2 Q2: e com todos prontos, a mesma regra do `start()` do servidor (sem isso o clique dava `not_ready`).
 */
export const canStart = (room: RoomState): boolean => (room.seats.length > 0 || room.config.bots > 0) && choosing(room).length === 0;

/** Auditoria 2 U1: a capa diz a regra do modo escolhido, lida de matchRules (a RACE do PR #87). */
export const tagline = (mode: ModeId, difficulty: DifficultyId): string => {
  const r = matchRules(mode, difficulty);
  if (!Number.isFinite(r.goalHeight)) return 'Sete torres, uma sala. Não deixe cair: vence quem ficar com vida.';
  return `Sete torres, uma sala. Leve a torre à META (${r.goalHeight} m) e segure ${r.finishHoldSeconds} s. `
    + `Em ${Math.round(r.timeLimitSeconds / 60)} min, vence a mais alta.`;
};

const SERIES_OPTION = 'series';
// #100: o numero de episodios vem da dificuldade (rules.ts seriesEpisodes); a tela da serie mostra "Ep. i de N".
const SERIES_LABEL = 'Série';

/** "Ep. 2 de 4" no alto da partida; vazio fora de serie. */
export const seriesLabel = (sr: SeriesState | null | undefined): string => (sr ? `Ep. ${sr.index} de ${sr.of}` : '');

/** Linha do intervalo/fim da serie na tela de resultados. */
export const seriesNote = (sr: SeriesState | null | undefined, secondsLeft: number | null): string => {
  if (!sr) return '';
  if (sr.done) return `Fim da série (${sr.of} episódios)`;
  return `Episódio ${sr.index} de ${sr.of} · próximo em ${secs(Math.max(0, secondsLeft ?? sr.nextInSeconds ?? 0))}`;
};

export class Lobby {
  readonly root = el('section', 'screen lobby');
  private readonly code = el('div', 'code');
  private readonly url = el('div', 'url');
  private readonly qr = el('img', 'qr');
  private readonly players = el('ol', 'players');
  private readonly startBtn = el('button', 'big', 'Iniciar');
  private readonly note = el('p', 'note');
  private readonly tagline = el('p', 'tagline', tagline('RACE', 'INTERN'));
  /** A serie nao tem select proprio: e a ultima opcao do select de episodio (o lobby nao muda de layout). */
  private readonly selects: Record<Exclude<keyof RoomConfig, 'series'>, HTMLSelectElement>;
  private host = false;

  constructor(private readonly h: UiHandlers) {
    // Primeira tela: nome do jogo no topo, sala + QR e jogadores no meio, "como jogar" e o palco embaixo.
    const brand = el('header', 'brand');
    const stripe = el('div', 'stripe');
    for (const c of ROSTER.slice(0, MAX_SEATS)) { const s = el('span'); s.style.background = CHARACTER_COLOR[c.id]; stripe.append(s); }
    brand.append(el('h1', 'logo', 'SEPTOWER'), stripe, this.tagline);
    const head = el('div', 'panel join');
    this.qr.alt = 'Escaneie com a câmera do celular no mesmo Wi-Fi para entrar nesta sala';
    this.qr.hidden = true;
    const info = el('div', 'joininfo');
    info.append(el('div', 'label', 'Sala'), this.code, el('div', 'label', 'No celular, abra:'), this.url);
    head.append(this.qr, info);
    const howto = el('ol', 'howto');
    for (const [n, t] of [['1', 'Escaneie o QR com o celular'], ['2', 'Escolha seu personagem'], ['3', 'Empilhe até a META. Magia atrapalha os rivais!']] as const) {
      const li = el('li');
      li.append(el('span', 'step', n), el('span', undefined, t));
      howto.append(li);
    }
    const opts = (pairs: [string, string][]) => {
      const s = el('select');
      for (const [v, t] of pairs) {
        const o = el('option', undefined, t);
        o.value = v;
        s.append(o);
      }
      s.addEventListener('change', () => this.sendConfig());
      return s;
    };
    this.selects = {
      theme: opts([['arcane', 'Arcano'], ['datacenter', 'Datacenter']]),
      episode: opts([...Object.values(EPISODES).map((e): [string, string] => [String(e.id), `${e.id}. ${e.names.arcane}`]), [SERIES_OPTION, SERIES_LABEL]]),
      mode: opts(Object.keys(MODES).map((m) => [m, m])),
      difficulty: opts(Object.keys(DIFFICULTIES).map((d) => [d, d])),
      bots: opts(Array.from({ length: MAX_SEATS + 1 }, (_, i) => [String(i), `${i} bots`])),
    };
    const form = el('div', 'form');
    const labels: Record<keyof typeof this.selects, string> = { theme: 'Tema', episode: 'Episódio', mode: 'Modo', difficulty: 'Dificuldade', bots: 'Bots' };
    for (const k of Object.keys(this.selects) as (keyof typeof this.selects)[]) {
      const l = el('label', undefined, labels[k]);
      l.append(this.selects[k]);
      form.append(l);
    }
    this.startBtn.addEventListener('click', () => this.h.onStart());
    const side = el('div', 'panel side');
    const top = el('div', 'sidehead');
    top.append(el('h2', undefined, 'Jogadores'), this.startBtn);
    side.append(top, this.players, form, this.note);
    // Palco: faixa vazia de proposito; os bonecos e a torre demo (3D, demo.ts lobbyDemo) aparecem por ela.
    this.root.append(brand, head, side, howto, el('div', 'stage'));
  }

  private sendConfig(): void {
    if (!this.host) return;
    const s = this.selects;
    const series = s.episode.value === SERIES_OPTION;
    this.h.send({
      t: 'config',
      config: {
        theme: s.theme.value as ThemeId, episode: series ? 1 : Number(s.episode.value) as EpisodeId, mode: s.mode.value as RoomConfig['mode'], difficulty: s.difficulty.value as RoomConfig['difficulty'], bots: Number(s.bots.value),
        ...(series ? { series: true } : {}),
      },
    });
  }

  render(room: RoomState, host: boolean): void {
    this.host = host;
    this.code.textContent = room.code;
    if (this.url.textContent !== room.joinUrl) {
      this.url.textContent = room.joinUrl;
      this.qr.hidden = true;
      // QR (do PR #6): so para endereco que o celular alcanca; localhost nao serve.
      const host = new URL(room.joinUrl, location.href).hostname;
      if (host !== 'localhost' && host !== '[::1]' && !host.startsWith('127.')) {
        try {
          const qr = qrcode(0, 'M');
          qr.addData(room.joinUrl);
          qr.make();
          this.qr.src = qr.createDataURL(8, 32);
          this.qr.hidden = false;
        } catch { /* URL longa demais para o QR: o texto do link continua na tela. */ }
      }
    }
    const c = room.config;
    this.selects.theme.value = c.theme;
    // Nome do episodio no tema escolhido.
    for (const o of Array.from(this.selects.episode.options)) if (o.value !== SERIES_OPTION) o.textContent = `${o.value}. ${EPISODES[Number(o.value) as EpisodeId].names[c.theme]}`;
    this.selects.episode.value = c.series ? SERIES_OPTION : String(c.episode);
    this.selects.mode.value = c.mode;
    this.selects.difficulty.value = c.difficulty;
    this.selects.bots.value = String(c.bots);
    for (const s of Object.values(this.selects)) s.disabled = !host;
    this.players.replaceChildren(...room.seats.map((s) => {
      const li = el('li');
      li.style.setProperty('--c', colorOf(s.character));
      const st = s.bot ? 'bot' : s.ready ? 'pronto' : s.connected ? 'escolhendo' : 'caiu';
      li.append(el('span', 'pname', s.name), el('span', 'pchar', characterName(s.character)), el('span', `pready ${st}`, st));
      return li;
    }));
    if (!room.seats.length) this.players.append(el('li', 'empty', 'Ninguém entrou ainda'));
    this.startBtn.hidden = !host;
    this.startBtn.disabled = !canStart(room);
    const wait = choosing(room);
    this.startBtn.title = !this.startBtn.disabled ? '' : wait.length ? `Esperando ${wait.join(', ')} escolher` : 'Espere alguém entrar pelo QR (ou ligue bots)';
    this.tagline.textContent = tagline(c.mode, c.difficulty);
    this.note.textContent = host ? '' : 'Esta tela assiste. Quem criou a sala comanda.';
  }

  error(text: string): void {
    this.note.textContent = text;
  }
}

/** HUD de cada vaga, preso ao ponto acima da torre. */
export class Hud {
  readonly root = el('section', 'hud');
  private readonly boxes: HTMLDivElement[] = [];
  private readonly goal = el('div', 'goal-label');
  private readonly seriesTag = el('div', 'series-label');
  private readonly reachedAt = new Map<number, number>();
  private readonly feedback = new HudFeedback();
  private readonly last: string[] = [];
  /** Cena congelada (?freeze=1): segura o destaque para o screenshot. */
  holdMs: number | null = null;

  constructor() {
    this.seriesTag.hidden = true;
    this.root.append(this.goal, this.seriesTag);
  }

  /** lost = flash vermelho; hit = nome e cor de quem lancou; blocked = escudo anulou. */
  flash(seat: number, kind: 'lost' | 'hit' | 'blocked', by: CharacterId | null, ms = this.holdMs ?? (kind === 'lost' ? 600 : 1600)): void {
    this.feedback.push(seat, kind, by, ms);
  }

  reset(): void {
    this.feedback.clear();
    this.reachedAt.clear();
    this.last.length = 0;
  }

  update(snap: MatchSnapshot | null, room: RoomState | null, screens: readonly SeatScreen[], goalScreen: SeatScreen | null, goal: number | null, holdSeconds: number, cues: CueTracker | null = null): void {
    const tag = seriesLabel(room?.series);
    this.seriesTag.hidden = tag === '';
    if (this.seriesTag.textContent !== tag) this.seriesTag.textContent = tag;
    const n = snap?.seats.length ?? 0;
    while (this.boxes.length < n) {
      const b = el('div', 'seat');
      b.append(el('div', 'count'), el('div', 'hitby'), el('div', 'charge', 'MAGIA PRONTA'), el('div', 'name'), el('div', 'char'), el('div', 'stats'), el('div', 'badges'));
      this.root.append(b);
      this.boxes.push(b);
    }
    const now = performance.now();
    // Mesmas regras do sim para os modificadores da vaga (RACE INTERN: Ciro sem o extra na chegada).
    const rules = room ? { mode: room.config.mode, difficulty: room.config.difficulty } : null;
    this.boxes.forEach((b, i) => {
      const s = snap?.seats[i];
      const sc = screens[i];
      if (!s || !sc || !sc.visible) { b.hidden = true; return; }
      b.hidden = false;
      b.style.transform = `translate(${sc.x.toFixed(0)}px, ${sc.y.toFixed(0)}px) translate(-50%, -100%)`;
      const info = room?.seats.find((x) => x.matchIndex === i);
      // Contagem 3-2-1: da passagem pela meta ate o fim da espera (Corrida).
      if (goal !== null && s.height >= goal && !s.finished) { if (!this.reachedAt.has(i)) this.reachedAt.set(i, now); }
      else this.reachedAt.delete(i);
      // Cena congelada: o relogio da contagem para no instante da meta (o screenshot nao depende da lentidao do quadro).
      const since = this.reachedAt.get(i) ?? null;
      // Ciro (Suite de Regressao): a espera da vaga soma o extra do elenco, entao a contagem comeca mais alta.
      const count = finishCountdown(since, this.holdMs !== null && since !== null ? since : now, finishHoldFor(s.character, holdSeconds, rules, n));
      const badges = s.effects.map((e) => effectVisual(effectBase(e.id)).badge).filter((x) => x !== '');
      if (s.magic.shield) badges.push('escudo');
      const extra = finishHoldFor(s.character, 0, rules, n);
      const cueTexts = [...(cues?.texts(i, now) ?? []), ...(count !== null && extra > 0 ? [`Regressão: +${secs(extra)}`] : [])];
      const signal = this.feedback.paint(i, now);
      const magic = signal?.magic;
      const charged = s.magic.charge >= 1;
      const key = [info?.name, s.character, s.lives, s.height.toFixed(1), s.finished, s.eliminated, count, badges.join('|'), cueTexts.join('|'), charged, magic?.kind, magic?.by].join('/');
      b.classList.toggle('flash', !!signal?.loss);
      b.classList.toggle('hit', !!magic);
      if (this.last[i] === key) return;
      this.last[i] = key;
      b.style.setProperty('--c', colorOf(s.character));
      const [countEl, hitEl, chargeEl, nameEl, charEl, statsEl, badgeEl] = Array.from(b.children) as HTMLElement[];
      countEl!.textContent = count === null ? '' : String(count);
      hitEl!.textContent = !magic ? '' : magic.kind === 'hit' ? `⚡ ${characterName(magic.by)}` : `escudo! (${characterName(magic.by)})`;
      hitEl!.style.setProperty('--by', magic ? colorOf(magic.by) : '#fff');
      chargeEl!.hidden = !charged;
      nameEl!.textContent = info?.name ?? `vaga ${i + 1}`;
      charEl!.textContent = characterName(s.character);
      const lives = s.lives === null ? '' : `  ${'♥'.repeat(Math.max(0, s.lives))}`;
      statsEl!.textContent = s.eliminated ? 'eliminado' : s.finished ? 'chegou!' : `${s.height.toFixed(1)} m${lives}`;
      badgeEl!.replaceChildren(...cueTexts.map((t) => el('span', 'badge cue', t)), ...badges.map((t) => el('span', 'badge', t)));
    });
    for (let i = n; i < this.boxes.length; i++) this.boxes[i]!.hidden = true;
    if (goal !== null && goalScreen?.visible) {
      this.goal.hidden = false;
      // Fixo no alto, ao centro: preso a linha da meta ele caia em cima da torre e do HUD de uma vaga (match-7).
      // A meta em si fica nas placas acesas de cada pedestal.
      this.goal.textContent = `META ${goal} m`;
    } else this.goal.hidden = true;
  }
}

export class Results {
  readonly root = el('section', 'screen results');
  private readonly title = el('h1');
  private readonly table = el('table');
  private readonly seriesNote = el('p', 'series-note');
  private readonly seriesTable = el('table', 'series-table');
  private readonly again = el('button', 'big', 'Jogar de novo');

  constructor(h: UiHandlers) {
    this.again.addEventListener('click', () => h.onAgain());
    this.seriesNote.hidden = this.seriesTable.hidden = true;
    this.root.append(this.title, this.table, this.seriesNote, this.seriesTable, this.again);
  }

  render(winner: number | null, rows: readonly ResultRow[], host: boolean, series: SeriesState | null = null, secondsLeft: number | null = null): void {
    const w = rows.find((r) => r.matchIndex === winner);
    this.title.textContent = w ? `${w.name} venceu!` : 'Fim de jogo';
    this.title.style.setProperty('--c', w ? colorOf(w.character) : '#fff');
    const sorted = [...rows].sort((a, b) => Number(b.matchIndex === winner) - Number(a.matchIndex === winner) || b.height - a.height);
    const head = el('tr');
    for (const t of ['', 'Jogador', 'Personagem', 'Altura', 'Perdidos', 'Magias', '']) head.append(el('th', undefined, t));
    this.table.replaceChildren(head, ...sorted.map((r, i) => {
      const tr = el('tr', r.matchIndex === winner ? 'win' : undefined);
      tr.style.setProperty('--c', colorOf(r.character));
      for (const t of [`${i + 1}.`, r.bot ? `${r.name} (bot)` : r.name, characterName(r.character), `${r.height.toFixed(1)} m`, String(r.lostBlocks), `${r.magicCast} lançadas, ${r.magicTaken} recebidas`, r.finished ? 'chegou' : r.eliminated ? 'eliminado' : '']) tr.append(el('td', undefined, t));
      return tr;
    }));
    this.again.hidden = !host;
    this.renderSeries(rows, series, secondsLeft);
  }

  /** Placar somado da serie no lugar da tabela do episodio. Fora de serie a tela fica como antes. */
  private renderSeries(rows: readonly ResultRow[], sr: SeriesState | null, secondsLeft: number | null): void {
    this.seriesNote.hidden = this.seriesTable.hidden = !sr;
    // Uma tabela so: em serie o placar somado toma o lugar da do episodio (2 tabelas com 7 vagas
    // passam da altura de uma TV 720p e cortam o botao de sair; review #93).
    this.table.hidden = !!sr;
    this.again.textContent = sr && !sr.done ? 'Sair da série' : 'Jogar de novo';
    if (!sr) return;
    this.seriesNote.textContent = seriesNote(sr, secondsLeft);
    const head = el('tr');
    for (const t of ['', 'Placar da série', 'Vitórias', 'Altura somada', 'Perdidos']) head.append(el('th', undefined, t));
    this.seriesTable.replaceChildren(head, ...sr.totals.map((t, i) => {
      const r = rows.find((x) => x.matchIndex === t.matchIndex);
      const tr = el('tr', i === 0 ? 'win' : undefined);
      tr.style.setProperty('--c', colorOf(r?.character ?? null));
      for (const v of [`${i + 1}.`, r ? (r.bot ? `${r.name} (bot)` : r.name) : `vaga ${t.matchIndex + 1}`, String(t.wins), `${t.height.toFixed(1)} m`, String(t.lostBlocks)]) tr.append(el('td', undefined, v));
      return tr;
    }));
  }
}
