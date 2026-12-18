// Desenho dos efeitos que nao ligam flag no snapshot: supremos de evento (cast/hit), teleporte (`snap`),
// solda, peca forcada e penalidade. Puro (sem Babylon): le snapshots e eventos, devolve texto e ids de corpo.
// O sim nao manda estes estados; aqui so se espelha o que os eventos e os corpos do snapshot ja provam.
import { effectBase, type BodySnapshot, type CharacterId, type MatchSnapshot, type SeatSnapshot } from '@septower/shared/view';
import { DIFFICULTIES, PHYSICS, resolveModifiers, SUPREME, type DifficultyId, type ModeId } from './shared.js';

type Mods = ReturnType<typeof resolveModifiers>;
/** Modo e dificuldade da sala: os modificadores e supremos que mudam por regra (rules.ts) dependem deles. */
export interface CueRules { mode: ModeId; difficulty: DifficultyId }

/**
 * Modificadores da vaga como o sim monta (sim.ts createSeat): base do elenco, depois raceCharacterMods (RACE) e
 * survivalCharacterMods6p (SURVIVAL com 6 vagas). Sem regras (cena de demo sem sala): so a base.
 */
export function seatModifiers(character: CharacterId | null, rules: CueRules | null, seats: number): Mods {
  const base = resolveModifiers(character);
  if (!character || !rules) return base;
  const d = DIFFICULTIES[rules.difficulty];
  const race = rules.mode === 'RACE' ? d.raceCharacterMods?.[character] : undefined;
  const survival6p = rules.mode === 'SURVIVAL' && seats === 6 ? d.survivalCharacterMods6p?.[character] : undefined;
  return { ...base, ...race, ...survival6p };
}

/**
 * Texto do supremo nesta partida. Onde a regra desliga o efeito (sim.ts light/dark sai antes), o texto diz que
 * nada aconteceu, em vez do efeito do elenco. `noEffect` (GameEvent): o sim diz que a magia nao mudou nada (sem
 * peca, sem hold, torre vazia, nao coube); fica o nome da magia e "sem efeito". `mods` = do lancador.
 */
export function spellText(who: CharacterId, side: 'light' | 'dark', mods: Mods, rules: CueRules | null, noEffect = false): string | null {
  if (side === 'dark') return who === 'jonas' && !mods.rivalPull ? 'Cabo: peça do rival não se mexe' : idle(SPELL_CUE[who].dark, noEffect);
  if (who === 'yara' && !mods.selfShield) return 'Planta Aprovada: sem escudo nesta partida';
  if (who === 'tavio' && rules) {
    const d = DIFFICULTIES[rules.difficulty];
    const fix = rules.mode === 'PUZZLE' ? d.puzzleSwarmFix : rules.mode === 'SURVIVAL' ? d.survivalSwarmFix : undefined;
    if (fix === false) return 'Swarm: nenhum bloco endireitado';
  }
  return idle(SPELL_CUE[who].light, noEffect);
}

/** Magia sem efeito: "Nome: sem efeito" no lugar do efeito que nao houve. */
const idle = (text: string | null, noEffect: boolean): string | null => (text && noEffect ? `${text.split(':', 1)[0]}: sem efeito` : text);

/** Segundos no HUD: virgula decimal e espaco nao separavel antes do "s" (o "s" nunca quebra sozinho). */
export const secs = (s: number): string => `${String(s).replace('.', ',')}\u00a0s`;

/**
 * Texto do supremo que nao liga flag (a metade com flag ja tem selo em effectVisual). null = a metade
 * liga flag, ou nao existe. Light aparece em quem lancou; dark em quem levou (so `hit`, nao `blocked`).
 */
export const SPELL_CUE: Readonly<Record<CharacterId, { light: string | null; dark: string | null }>> = {
  dorval: { light: null, dark: 'Pivot: vem MEGA6' },
  brisa: { light: `Daily: ${SUPREME.brisa.weldCount} blocos soldados`, dark: null },
  tavio: { light: 'Swarm: bloco endireitado', dark: null },
  hugo: { light: 'Repriorizou: vem viga I', dark: 'NFR: vem 2x2x2' },
  ivo: { light: `Auto-Layout: ${SUPREME.ivo.realignCount} realinhados`, dark: null },
  zeno: { light: null, dark: 'z-index: topo empurrado' },
  bento: { light: `ROLLBACK: -${secs(SUPREME.bento.rollbackSeconds)}`, dark: 'GC: congelado' },
  otto: { light: null, dark: null },
  dimas: { light: null, dark: null },
  ciro: { light: null, dark: null },
  jonas: { light: `Organização: torre arrumada ${secs(SUPREME.jonas.organizeSeconds)}`, dark: 'Cabo: peça puxada pro meio' },
  yara: { light: 'Planta Aprovada: +1 escudo', dark: `Fora do projeto: vem ${SUPREME.yara.darkPiece}` },
  nilo: { light: `Prova de Conceito: vem ${SUPREME.nilo.lightPiece}`, dark: `Refatoração: peça subiu ${SUPREME.nilo.liftMeters} m` },
  lia: { light: 'Mudança de Requisito: peça trocada', dark: 'Requisito mudou: peça girou' },
  rita: { light: 'Acesso Remoto: peça no melhor encaixe', dark: 'Chamado transferido: peça foi pro hold' },
  ari: { light: `Piloto Automático: ${SUPREME.ari.autopilotPieces} peças no encaixe`, dark: `Prompt injection: esquerda e direita trocadas por ${secs(SUPREME.ari.injectionSeconds)}` },
  vera: { light: 'Despacho: magias dark arquivadas', dark: `Falta assinatura: hard drop travado ${secs(SUPREME.vera.signatureSeconds)}` },
  felix: { light: 'Lastro: blocos pousados pesam o dobro', dark: 'Corte de verba: carga da magia zerada' },
  gilda: { light: 'Balanço fechado: torre parada', dark: 'Baixa contábil: bloco do topo removido' },
  pedro: { light: `Prorrogação: ${SUPREME.pedro.slowNext + 1} peças mais devagar`, dark: `Juros de mora: peça mais rápida por ${secs(SUPREME.pedro.fastSeconds)}` },
  olga: { light: 'Reconvenção: a próxima magia dark volta', dark: `Prazo em dobro: mover e girar mais lentos por ${secs(SUPREME.olga.slowInputSeconds)}` },
  mara: { light: 'Recrutamento: a próxima peça é a que melhor encaixa', dark: `Clima tenso: rajada na torre por ${secs(SUPREME.mara.gustSeconds)}` },
  raul: { light: `Desconto: a peça da vez perdeu ${SUPREME.raul.discountCells} cubo`, dark: `Venda casada: a peça ganhou ${SUPREME.raul.bundleCells} cubo` },
  caio: { light: `Atalho: a peça desceu até ${SUPREME.caio.shortcutMeters} m da torre`, dark: 'Estrada esburacada: solavanco na torre' },
};

/** Quanto tempo um texto de evento fica no HUD e quanto dura o brilho de teleporte. */
export const CUE_MS = 2200;
/** m/s: acima disto a peca ativa esta em hard drop (sim.ts: base 2, soft 6, hard 30 x hardDropMul). */
export const HARD_FALL = 12;
const pct = (mul: number): number => Math.round(Math.abs(mul - 1) * 100);
export const FLASH_MS = 600;

interface SeatTrack {
  seen: Set<number>;
  activeId: number | null;
  /** Dimas: pecas que ainda vao nascer com queda mais rapida. */
  penaltyLeft: number;
  penalizedId: number | null;
  penaltyMul: number;
  /** Otto: peca ativa e a acoplada de 6 cubos. */
  coupledId: number | null;
  /** Supremo que troca a proxima peca (sim.ts forcedNext vence megaPieceEvery): essa peca nao e a acoplada. */
  forced: boolean;
  /** Pousos vistos (eventos `land`): abracadeira e alerta de manutencao do Jonas contam por aqui, como sim.ts `lands`. */
  lands: number;
  /** Ultima pose da peca ativa (y, tick): velocidade de queda para o hard drop da Yara. */
  fall: { id: number; y: number; tick: number } | null;
  texts: { text: string; until: number }[];
}

/** Ultimo corpo que nao e a ponte do Otto: a peca ativa (sim.ts bodiesOf: pousados + ativo + ponte). */
function activeOf(seat: SeatSnapshot, bridges: ReadonlySet<number>): BodySnapshot | null {
  for (let i = seat.bodies.length - 1; i >= 0; i--) if (!bridges.has(seat.bodies[i]!.id)) return seat.bodies[i]!;
  return null;
}

export class CueTracker {
  private readonly seats: SeatTrack[] = [];
  /** Corpos soldados pela Brisa (light). Saem quando o corpo some do snapshot. */
  readonly welded = new Set<number>();
  /** Corpo -> fim do brilho de teleporte (ROLLBACK, realinhar, endireitar, CLS). */
  readonly flashUntil = new Map<number, number>();
  private readonly bridges = new Set<number>();
  /** Cena congelada (?freeze=1): o texto e o brilho nao expiram. */
  holdMs: number | null = null;
  /** Regras da sala (main.ts applyRoom). Ficam no reset: a sala troca as regras, nao a partida. */
  private rules: CueRules | null = null;

  setRules(mode: ModeId, difficulty: DifficultyId): void {
    this.rules = { mode, difficulty };
  }

  reset(): void {
    this.seats.length = 0;
    this.welded.clear();
    this.flashUntil.clear();
    this.bridges.clear();
  }

  private track(i: number): SeatTrack {
    return (this.seats[i] ??= { seen: new Set(), activeId: null, penaltyLeft: 0, penalizedId: null, penaltyMul: 1, coupledId: null, forced: false, lands: 0, fall: null, texts: [] });
  }

  private say(i: number, text: string, now: number): void {
    const t = this.track(i);
    t.texts = t.texts.filter((x) => x.text !== text);
    t.texts.push({ text, until: now + (this.holdMs ?? CUE_MS) });
  }

  push(snap: MatchSnapshot, now: number): void {
    const flashFor = this.holdMs ?? FLASH_MS;
    // Ponte do Otto: o efeito `bridge` vive enquanto o corpo vive, e sim.ts bodiesOf poe a ponte por ultimo.
    // Assim a arena que entra no meio (snapshot sem o evento cast) tambem acha a ponte.
    for (const seat of snap.seats) {
      const last = seat.bodies[seat.bodies.length - 1];
      if (last && seat.effects.some((x) => effectBase(x.id) === 'bridge')) this.bridges.add(last.id);
    }
    const mods = (i: number): Mods => seatModifiers(snap.seats[i]?.character ?? null, this.rules, snap.seats.length);
    for (const [k, e] of snap.events.entries()) {
      const who = e.character;
      if (e.type === 'cast' && e.side === 'light' && who) {
        const text = spellText(who, 'light', mods(e.from), this.rules, e.noEffect);
        if (text) this.say(e.from, text, now);
        if (who === 'hugo' || who === 'nilo' || who === 'mara') this.track(e.from).forced = true;
        const seat = snap.seats[e.from];
        if (who === 'brisa' && seat && !e.noEffect) {
          // Solda os ultimos pousados (sem a peca ativa), na ordem do sim (landed.slice(-weldCount)).
          // Pecas que pousaram depois do cast, ainda antes deste snapshot, nao estavam na solda: tirar do fim.
          const landed = seat.bodies.filter((b) => !this.bridges.has(b.id));
          landed.pop();
          const after = snap.events.slice(k + 1).filter((x) => x.type === 'land' && x.from === e.from).length;
          landed.length = Math.max(0, landed.length - after);
          for (const b of landed.slice(-SUPREME.brisa.weldCount)) this.welded.add(b.id);
        }
        if (who === 'otto' && seat) {
          // A ponte nasce neste snapshot: e o ultimo corpo e ainda nao foi visto.
          const last = seat.bodies[seat.bodies.length - 1];
          if (last && !this.track(e.from).seen.has(last.id)) this.bridges.add(last.id);
        }
      } else if (e.type === 'hit' && e.to !== undefined && who) {
        let text = spellText(who, 'dark', mods(e.from), this.rules, e.noEffect);
        // Recurso (Olga): os segundos do texto sao os do alvo, como no sim (darkTicks).
        const k = mods(e.to).darkDurationMul;
        if (text && k !== 1) text = text.replace(/(\d+(?:,\d+)?)\u00a0s/g, (_, n: string) => secs(Number(n.replace(',', '.')) * k));
        if (text) this.say(e.to, text, now);
        // Reconvencao (Olga light): a magia dark voltou para quem lancou (o unico acerto com from = to).
        if (e.to === e.from) this.say(e.to, 'Reconvenção: a magia voltou', now);
        if (who === 'dorval' || who === 'hugo') this.track(e.to).forced = true;
        const target = snap.seats[e.to];
        // Zeno: magia dark recebida faz a peca ativa pular meio bloco (sim.ts darkReceived, `snap` no corpo).
        if (target?.character === 'zeno' && mods(e.to).layoutShift > 0) {
          const a = activeOf(target, this.bridges);
          if (a?.snap) this.say(e.to, 'Layout Shift: peça pulou', now);
        }
      } else if (e.type === 'lost') {
        const m = mods(e.from);
        const n = m.lostBlockPenaltyPieces;
        // shortcut: evento antes do nascimento no mesmo snapshot; se o sim nascer antes de perder no mesmo
        // intervalo de 33 ms, a marca cai na peca seguinte. Mandar `penalized` no snapshot se isso pesar.
        if (n > 0) { const t = this.track(e.from); t.penaltyLeft = n; t.penaltyMul = m.lostBlockPenaltyFallMul; }
      } else if (e.type === 'land') {
        // shortcut: arena que entra no meio da partida conta do zero e erra a vez da abracadeira; mandar `lands` no
        // snapshot se isso pesar.
        const m = mods(e.from);
        const t = this.track(e.from);
        t.lands++;
        if (m.cableTie && t.lands % m.cableTie.every === 0) this.say(e.from, `Abraçadeira: bloco firme ${secs(m.cableTie.seconds)}`, now);
        if (m.maintAlert && t.lands % m.maintAlert.every === 0) this.say(e.from, 'Manutenção: alerta disparado', now);
        if (m.landFrictionMul !== 1) this.say(e.from, `Cálculo estrutural: +${pct(m.landFrictionMul)}% atrito`, now);
      }
    }
    for (const seat of snap.seats) {
      const t = this.track(seat.index);
      for (const b of seat.bodies) if (b.snap) this.flashUntil.set(b.id, now + flashFor);
      const a = activeOf(seat, this.bridges);
      if (a && !t.seen.has(a.id)) {
        // Peca nova: nasceu agora (todo nascimento tem id novo).
        t.activeId = a.id;
        t.penalizedId = null;
        if (t.penaltyLeft > 0) { t.penaltyLeft--; t.penalizedId = a.id; }
        // shortcut: o Hold nasce a peca guardada sem gastar forcedNext; aqui o Hold gasta. Mandar `coupled` no snapshot se pesar.
        const forced = t.forced;
        t.forced = false;
        const every = mods(seat.index).megaPieceEvery;
        t.coupledId = !forced && every > 0 && a.kind === 'MEGA6' ? a.id : null;
      } else if (!a || a.id !== t.activeId) t.activeId = a?.id ?? null;
      // Yara: hard drop mais lento. Queda acima de HARD_FALL m/s so pode ser hard drop (base 2, soft 6).
      const mul = mods(seat.index).hardDropMul;
      if (a && mul !== 1) {
        const f = t.fall;
        if (f && f.id === a.id && snap.tick > f.tick && (f.y - a.pos.y) / ((snap.tick - f.tick) / PHYSICS.tickHz) > HARD_FALL) {
          this.say(seat.index, `Acabamento impecável: hard drop -${pct(mul)}%`, now);
        }
        t.fall = { id: a.id, y: a.pos.y, tick: snap.tick };
      }
      for (const b of seat.bodies) t.seen.add(b.id);
    }
    const alive = new Set<number>();
    for (const seat of snap.seats) for (const b of seat.bodies) alive.add(b.id);
    for (const id of this.welded) if (!alive.has(id)) this.welded.delete(id);
    for (const [id, until] of this.flashUntil) if (!alive.has(id) || until < now) this.flashUntil.delete(id);
  }

  /** Textos da vaga agora (HUD). */
  texts(seat: number, now: number): string[] {
    const t = this.seats[seat];
    if (!t) return [];
    const out = t.texts.filter((x) => this.holdMs !== null || x.until > now).map((x) => x.text);
    if (t.activeId !== null && t.activeId === t.penalizedId) {
      out.push(`Caminho crítico: queda +${Math.round((t.penaltyMul - 1) * 100)}%`);
    }
    if (t.activeId !== null && t.activeId === t.coupledId) out.push('Acoplada: MEGA6');
    return out;
  }

  /**
   * true enquanto algum brilho precisa de quadro novo. Tira os vencidos aqui (o fim da partida para os snapshots,
   * entao push() nao limpa mais) e devolve true uma ultima vez para o quadro que apaga o brilho.
   */
  flashing(now: number): boolean {
    let ended = false;
    if (this.holdMs === null) for (const [id, until] of this.flashUntil) if (until <= now) { this.flashUntil.delete(id); ended = true; }
    return ended || this.flashUntil.size > 0;
  }

  /** 0..1: brilho de teleporte do corpo agora. */
  flash(id: number, now: number): number {
    const until = this.flashUntil.get(id);
    if (until === undefined) return 0;
    if (this.holdMs !== null) return 1;
    return Math.max(0, Math.min(1, (until - now) / FLASH_MS));
  }
}

/**
 * Segundos de espera na chegada para a vaga (Ciro: Suite de Regressao soma ao modo). Le os mesmos modificadores do sim
 * (seatModifiers): na RACE INTERN o raceCharacterMods tira o extra do Ciro, e a contagem tem que fechar junto com o sim.
 */
export const finishHoldFor = (character: CharacterId | null, modeSeconds: number, rules: CueRules | null = null, seats = 0): number =>
  modeSeconds + seatModifiers(character, rules, seats).finishHoldExtraSeconds;
