// Telas em HTML por cima do canvas: lobby, HUD por vaga, resultados. So le estado; manda pedidos ao servidor.
import type { ArenaMsg, ResultRow, RoomConfig, RoomState } from '@septower/shared/net';
import { effectBase, type CharacterId, type MatchSnapshot } from '@septower/shared/view';
import { CHARACTER_COLOR, effectVisual } from './look.js';
import { finishCountdown } from './juice.js';
import { DIFFICULTIES, EPISODES, MAX_SEATS, MODES, ROSTER, type EpisodeId, type ThemeId } from './shared.js';
import type { SeatScreen } from './scene.js';
import { finishHoldFor, type CueTracker } from './cues.js';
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

export class Lobby {
  readonly root = el('section', 'screen lobby');
  private readonly code = el('div', 'code');
  private readonly url = el('div', 'url');
  private readonly qr = el('img', 'qr');
  private readonly players = el('ol', 'players');
  private readonly startBtn = el('button', 'big', 'Iniciar');
  private readonly note = el('p', 'note');
  private readonly selects: Record<keyof RoomConfig, HTMLSelectElement>;
  private host = false;

  constructor(private readonly h: UiHandlers) {
    const head = el('div', 'head');
    this.qr.alt = 'Escaneie com a câmera do celular no mesmo Wi-Fi para entrar nesta sala';
    this.qr.hidden = true;
    head.append(el('div', 'label', 'Sala'), this.code, this.qr, el('div', 'label', 'No celular, abra:'), this.url);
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
      theme: opts([['arcane', 'Arcano'], ['vek', 'Vek']]),
      episode: opts(Object.values(EPISODES).map((e) => [String(e.id), `${e.id}. ${e.names.arcane}`])),
      mode: opts(Object.keys(MODES).map((m) => [m, m])),
      difficulty: opts(Object.keys(DIFFICULTIES).map((d) => [d, d])),
      bots: opts(Array.from({ length: MAX_SEATS + 1 }, (_, i) => [String(i), `${i} bots`])),
    };
    const form = el('div', 'form');
    const labels: Record<keyof RoomConfig, string> = { theme: 'Tema', episode: 'Episodio', mode: 'Modo', difficulty: 'Dificuldade', bots: 'Bots' };
    for (const k of Object.keys(this.selects) as (keyof RoomConfig)[]) {
      const l = el('label', undefined, labels[k]);
      l.append(this.selects[k]);
      form.append(l);
    }
    this.startBtn.addEventListener('click', () => this.h.onStart());
    const side = el('div', 'side');
    side.append(el('h2', undefined, 'Jogadores'), this.players, form, this.startBtn, this.note);
    this.root.append(head, side);
  }

  private sendConfig(): void {
    if (!this.host) return;
    const s = this.selects;
    this.h.send({
      t: 'config',
      config: { theme: s.theme.value as ThemeId, episode: Number(s.episode.value) as EpisodeId, mode: s.mode.value as RoomConfig['mode'], difficulty: s.difficulty.value as RoomConfig['difficulty'], bots: Number(s.bots.value) },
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
          this.qr.src = qr.createDataURL(8, 2);
          this.qr.hidden = false;
        } catch { /* URL longa demais para o QR: o texto do link continua na tela. */ }
      }
    }
    const c = room.config;
    this.selects.theme.value = c.theme;
    // Nome do episodio no tema escolhido.
    for (const o of Array.from(this.selects.episode.options)) o.textContent = `${o.value}. ${EPISODES[Number(o.value) as EpisodeId].names[c.theme]}`;
    this.selects.episode.value = String(c.episode);
    this.selects.mode.value = c.mode;
    this.selects.difficulty.value = c.difficulty;
    this.selects.bots.value = String(c.bots);
    for (const s of Object.values(this.selects)) s.disabled = !host;
    this.players.replaceChildren(...room.seats.map((s) => {
      const li = el('li');
      li.style.setProperty('--c', colorOf(s.character));
      li.append(el('span', 'pname', s.name), el('span', 'pchar', characterName(s.character)), el('span', 'pready', s.bot ? 'bot' : s.ready ? 'pronto' : s.connected ? 'escolhendo' : 'caiu'));
      return li;
    }));
    if (!room.seats.length) this.players.append(el('li', 'empty', 'Ninguem entrou ainda'));
    this.startBtn.hidden = !host;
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
  private readonly reachedAt = new Map<number, number>();
  private readonly flashUntil = new Map<number, { until: number; cls: 'hit' | 'blocked'; text: string; color: string }>();
  /** Perda tem slot proprio: um lost no mesmo tick do raio nao apaga o nome de quem lancou. */
  private readonly lostUntil = new Map<number, number>();
  private readonly last: string[] = [];
  /** Cena congelada (?freeze=1): segura o destaque para o screenshot. */
  holdMs: number | null = null;

  constructor() {
    this.root.append(this.goal);
  }

  /** lost = flash vermelho; hit = nome e cor de quem lancou; blocked = escudo anulou. */
  flash(seat: number, kind: 'lost' | 'hit' | 'blocked', by: CharacterId | null, ms = this.holdMs ?? (kind === 'lost' ? 600 : 1600)): void {
    if (kind === 'lost') { this.lostUntil.set(seat, performance.now() + ms); return; }
    const text = kind === 'hit' ? `⚡ ${characterName(by)}` : `escudo! (${characterName(by)})`;
    this.flashUntil.set(seat, { until: performance.now() + ms, cls: kind, text, color: colorOf(by) });
  }

  update(snap: MatchSnapshot | null, room: RoomState | null, screens: readonly SeatScreen[], goalScreen: SeatScreen | null, goal: number | null, holdSeconds: number, cues: CueTracker | null = null): void {
    const n = snap?.seats.length ?? 0;
    while (this.boxes.length < n) {
      const b = el('div', 'seat');
      b.append(el('div', 'count'), el('div', 'hitby'), el('div', 'charge', 'MAGIA PRONTA'), el('div', 'name'), el('div', 'char'), el('div', 'stats'), el('div', 'badges'));
      this.root.append(b);
      this.boxes.push(b);
    }
    const now = performance.now();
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
      // Aurelio (Suite de Regressao): a espera da vaga soma o extra do elenco, entao a contagem comeca mais alta.
      const count = finishCountdown(since, this.holdMs !== null && since !== null ? since : now, finishHoldFor(s.character, holdSeconds));
      const badges = s.effects.map((e) => effectVisual(effectBase(e.id)).badge).filter((x) => x !== '');
      if (s.magic.shield) badges.push('escudo');
      const extra = finishHoldFor(s.character, 0);
      const cueTexts = [...(cues?.texts(i, now) ?? []), ...(count !== null && extra > 0 ? [`Regressao: +${String(extra).replace('.', ',')} s`] : [])];
      const fl = this.flashUntil.get(i);
      const flash = fl && fl.until > now ? fl : null;
      const lost = (this.lostUntil.get(i) ?? 0) > now;
      const charged = s.magic.charge >= 1;
      const key = [info?.name, s.character, s.lives, s.height.toFixed(1), s.finished, s.eliminated, count, badges.join('|'), cueTexts.join('|'), charged, flash?.text, flash?.cls].join('/');
      b.classList.toggle('flash', lost);
      b.classList.toggle('hit', flash !== null);
      if (this.last[i] === key) return;
      this.last[i] = key;
      b.style.setProperty('--c', colorOf(s.character));
      const [countEl, hitEl, chargeEl, nameEl, charEl, statsEl, badgeEl] = Array.from(b.children) as HTMLElement[];
      countEl!.textContent = count === null ? '' : String(count);
      hitEl!.textContent = flash?.text ?? '';
      hitEl!.style.setProperty('--by', flash?.color ?? '#fff');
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
      this.goal.textContent = `META ${goal} m`;
      this.goal.style.transform = `translate(${goalScreen.x.toFixed(0)}px, ${goalScreen.y.toFixed(0)}px) translate(0, -50%)`;
    } else this.goal.hidden = true;
  }
}

export class Results {
  readonly root = el('section', 'screen results');
  private readonly title = el('h1');
  private readonly table = el('table');
  private readonly again = el('button', 'big', 'Jogar de novo');

  constructor(h: UiHandlers) {
    this.again.addEventListener('click', () => h.onAgain());
    this.root.append(this.title, this.table, this.again);
  }

  render(winner: number | null, rows: readonly ResultRow[], host: boolean): void {
    const w = rows.find((r) => r.matchIndex === winner);
    this.title.textContent = w ? `${w.name} venceu!` : 'Fim de jogo';
    this.title.style.setProperty('--c', w ? colorOf(w.character) : '#fff');
    const sorted = [...rows].sort((a, b) => Number(b.matchIndex === winner) - Number(a.matchIndex === winner) || b.height - a.height);
    const head = el('tr');
    for (const t of ['', 'Jogador', 'Personagem', 'Altura', 'Perdidos', 'Magias', '']) head.append(el('th', undefined, t));
    this.table.replaceChildren(head, ...sorted.map((r, i) => {
      const tr = el('tr', r.matchIndex === winner ? 'win' : undefined);
      tr.style.setProperty('--c', colorOf(r.character));
      for (const t of [`${i + 1}.`, r.bot ? `${r.name} (bot)` : r.name, characterName(r.character), `${r.height.toFixed(1)} m`, String(r.lostBlocks), `${r.magicCast} lancadas, ${r.magicTaken} recebidas`, r.finished ? 'chegou' : r.eliminated ? 'eliminado' : '']) tr.append(el('td', undefined, t));
      return tr;
    }));
    this.again.hidden = !host;
  }
}
