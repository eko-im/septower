// Como o controle mostra cada flag de efeito e cada trava de input. Puro; testado em test/effects.test.ts.
// `switch` exaustivo em EffectBase: id novo em EFFECT_IDS sem desenho aqui quebra o tsc.
// Icones so do plano basico do Unicode (emoji falta em muito celular e no Chromium headless).
import type { SelfSnapshot } from '@septower/shared/net';
import { effectBase, type EffectBase, type EffectId } from '@septower/shared/view';
import type { CharacterId, Modifiers } from '../../../packages/shared/src/roster.js';

export interface EffectView {
  icon: string;
  /** Texto curto para a tela. */
  text: string;
  /** O que o efeito tira do jogador: todos os inputs, so o giro, so o hard drop, ou nada. */
  blocks: 'all' | 'rotate' | 'hard' | null;
}

export function effectBaseView(base: EffectBase): EffectView {
  switch (base) {
    case 'json-terminal': return { icon: '{}', text: 'terminal de bolso', blocks: null };
    case 'crisis': return { icon: '✚', text: 'gestão de crise', blocks: null };
    case 'pixel-tremor': return { icon: '≈', text: 'torre tremendo', blocks: null };
    case 'adr-review': return { icon: '✎', text: 'ADR em revisão: sem hard drop', blocks: 'hard' };
    case 'stress': return { icon: '⚠', text: 'bloco instável', blocks: null };
    case 'rotation-lock': return { icon: '⟳', text: 'daily: giro travado', blocks: 'rotate' };
    case 'fake-preview': return { icon: '?', text: 'fila escondida', blocks: null };
    case 'low-contrast': return { icon: '◐', text: 'sem contraste', blocks: null };
    case 'z-index': return { icon: '⇱', text: 'z-index: atravessa a lateral', blocks: null };
    case 'bridge': return { icon: '⌒', text: 'conserto: ponte', blocks: null };
    case 'cors': return { icon: '⇄', text: 'CORS: metade dos comandos cai', blocks: 'all' };
    case 'laser': return { icon: '┆', text: 'linha-guia', blocks: null };
    case 'status-modal': return { icon: '☰', text: 'status report: comandos travados', blocks: 'all' };
    case 'context-switch': return { icon: '⇆', text: 'esquerda e direita trocadas', blocks: null };
    case 'quality-gate': return { icon: '✓', text: 'quality gate ativo', blocks: null };
    case 'jelly': return { icon: '◍', text: 'próxima peça de gelatina', blocks: null };
    default: {
      const never: never = base;
      throw new Error(`efeito sem desenho: ${String(never)}`);
    }
  }
}

export const effectView = (id: EffectId): EffectView => effectBaseView(effectBase(id));

/** Modificador continuo do personagem que vira etiqueta fixa no controle (o jogador sente e ve a regra). */
export type TraitId = 'fallSpeedMul' | 'inputCooldownMul' | 'lowMassMul' | 'highCooldownMul' | 'gridSnap' | 'lostBlockPenalty' | 'finishHoldExtra'
  | 'cableTie' | 'landFrictionMul' | 'hardDropMul' | 'chargeMul' | 'softDropMul' | 'rotateCooldownMul' | 'spawnLowerMeters' | 'autoOrient' | 'noHold'
  | 'startHold' | 'noPreview' | 'lostChargeRefund' | 'spawnLock' | 'shieldEvery' | 'moveCooldownMul' | 'darkDurationMul' | 'magicCooldownMul'
  | 'windMul' | 'spawnSpin' | 'hitCommission' | 'spawnOffset';

export interface Trait {
  id: TraitId;
  icon: string;
  text: string;
}

const pct = (mul: number): number => Math.round(Math.abs(mul - 1) * 100);
const sec = (s: number): string => String(s).replace('.', ',');

/**
 * Etiquetas fixas a partir dos numeros que o sim le (roster.ts). Sem personagem ou modificador no padrao = nada.
 * Os textos saem dos numeros: mudar o numero no elenco muda a etiqueta.
 */
export function traitChips(m: Modifiers): Trait[] {
  const out: Trait[] = [];
  if (m.fallSpeedMul !== 1) out.push({ id: 'fallSpeedMul', icon: '⇩', text: `pra ontem: queda +${pct(m.fallSpeedMul)}%` });
  if (m.inputCooldownMul !== 1) {
    const text = m.inputCooldownMul < 1 ? `120 Hz: espera -${pct(m.inputCooldownMul)}%` : `comitê: espera +${pct(m.inputCooldownMul)}%`;
    out.push({ id: 'inputCooldownMul', icon: m.inputCooldownMul < 1 ? '»' : '⌛', text });
  }
  if (m.lowMassMul !== 1) {
    const where = m.lowMassBelowY < 0 ? 'na metade de baixo' : `até ${sec(m.lowMassBelowY)} m`;
    out.push({ id: 'lowMassMul', icon: '▼', text: `base +${pct(m.lowMassMul)}% de massa ${where}` });
  }
  if (m.highCooldownMul !== 1) out.push({ id: 'highCooldownMul', icon: '▲', text: `topo ágil: espera -${pct(m.highCooldownMul)}%` });
  if (m.gridSnap) out.push({ id: 'gridSnap', icon: '▦', text: `snap: encaixe alinhado +${pct(m.gridSnap.frictionMul)}% de atrito` });
  if (m.lostBlockPenaltyPieces > 0) {
    out.push({ id: 'lostBlockPenalty', icon: '⏱', text: `perdeu bloco: ${m.lostBlockPenaltyPieces} peças +${pct(m.lostBlockPenaltyFallMul)}% de queda` });
  }
  if (m.finishHoldExtraSeconds > 0) out.push({ id: 'finishHoldExtra', icon: '✓', text: `regressão: +${sec(m.finishHoldExtraSeconds)} s estável na chegada` });
  if (m.cableTie) out.push({ id: 'cableTie', icon: '◎', text: `abraçadeira: a cada ${m.cableTie.every} pousos, bloco firme ${sec(m.cableTie.seconds)} s` });
  if (m.landFrictionMul !== 1) out.push({ id: 'landFrictionMul', icon: '▤', text: `cálculo estrutural: +${pct(m.landFrictionMul)}% de atrito no pouso` });
  if (m.hardDropMul !== 1) out.push({ id: 'hardDropMul', icon: '⇊', text: `acabamento impecável: hard drop -${pct(m.hardDropMul)}%` });
  if (m.chargeMul !== 1) {
    const text = m.chargeMul > 1 ? `requisito bem escrito: carga +${pct(m.chargeMul)}% por pouso` : `fluxo de aprovação: carga -${pct(m.chargeMul)}% por pouso`;
    out.push({ id: 'chargeMul', icon: '✦', text });
  }
  if (m.softDropMul !== 1) {
    const text = m.softDropMul < 1 ? `só mais um detalhe: soft drop -${pct(m.softDropMul)}%` : `pagamento antecipado: soft drop +${pct(m.softDropMul)}%`;
    out.push({ id: 'softDropMul', icon: '⇣', text });
  }
  if (m.rotateCooldownMul !== 1) {
    const text = m.rotateCooldownMul < 1 ? `script pronto: girar espera -${pct(m.rotateCooldownMul)}%` : `mala pesada: girar espera +${pct(m.rotateCooldownMul)}%`;
    out.push({ id: 'rotateCooldownMul', icon: '⟳', text });
  }
  if (m.spawnLowerMeters !== 0) out.push({ id: 'spawnLowerMeters', icon: '⤓', text: `plantão lotado: peça nasce ${sec(m.spawnLowerMeters)} m mais perto` });
  if (m.autoOrient) out.push({ id: 'autoOrient', icon: '⟲', text: 'autocompletar: a peça nasce girada pro encaixe' });
  if (m.holdSlots === 0) out.push({ id: 'noHold', icon: '∅', text: 'janela de contexto: sem hold' });
  if (m.startHold) out.push({ id: 'startHold', icon: '▣', text: `arquivo organizado: começa com ${m.startHold} no hold` });
  if (m.previewCount === 0) out.push({ id: 'noPreview', icon: '✉', text: 'aguardando protocolo: sem fila' });
  if (m.lostChargeRefund > 0) out.push({ id: 'lostChargeRefund', icon: '↺', text: `estorno: bloco perdido soma ${Math.round(m.lostChargeRefund * 100)}% de um pouso à carga` });
  if (m.spawnLockSeconds > 0) out.push({ id: 'spawnLock', icon: '⊘', text: `dupla conferência: peça nova travada ${sec(m.spawnLockSeconds)} s` });
  if (m.shieldEvery) out.push({ id: 'shieldEvery', icon: '⛉', text: `provisão: a cada ${m.shieldEvery.every} pousos, 1 escudo` });
  if (m.moveCooldownMul !== 1) {
    const text = m.moveCooldownMul < 1 ? `pé na estrada: mover espera -${pct(m.moveCooldownMul)}%` : `partida dobrada: mover espera +${pct(m.moveCooldownMul)}%`;
    out.push({ id: 'moveCooldownMul', icon: '⇄', text });
  }
  if (m.darkDurationMul !== 1) out.push({ id: 'darkDurationMul', icon: '⚖', text: `recurso: magia dark com prazo -${pct(m.darkDurationMul)}%` });
  if (m.magicCooldownMul !== 1) out.push({ id: 'magicCooldownMul', icon: '§', text: `parecer prévio: recarga da magia +${pct(m.magicCooldownMul)}%` });
  if (m.windMul !== 1) out.push({ id: 'windMul', icon: '☁', text: `pesquisa de clima: vento -${pct(m.windMul)}%` });
  if (m.spawnSpin !== 0) out.push({ id: 'spawnSpin', icon: '↻', text: 'dinâmica de grupo: cada peça nasce ¼ de volta mais girada' });
  if (m.hitCommission > 0) out.push({ id: 'hitCommission', icon: '$', text: `comissão: acerto dark adianta ${sec(m.hitCommission)} pouso da carga` });
  if (m.spawnOffset !== 0) out.push({ id: 'spawnOffset', icon: '↔', text: `prospecção ativa: peça nasce ${sec(m.spawnOffset)} m fora do centro` });
  return out;
}

/** Prefixo da trava do proprio personagem (o motivo dele), na frente do tempo travado. */
const LOCK_WHY: Readonly<Partial<Record<CharacterId, string>>> = { tavio: 'HTTP 429: ', jonas: 'alerta de manutenção: ', felix: 'dupla conferência: ' };

export interface LockReason {
  /** Id do efeito, ou 'locked' para lockedTicks. */
  id: string;
  icon: string;
  text: string;
}

/** Motivos de input travado agora, so a partir do snapshot. Vazio = livre. */
export function lockReasons(seat: SelfSnapshot, tickHz: number): LockReason[] {
  const out: LockReason[] = [];
  if (seat.lockedTicks > 0) {
    const s = (Math.ceil((seat.lockedTicks / tickHz) * 10) / 10).toFixed(1).replace('.', ',');
    const why = seat.character ? LOCK_WHY[seat.character] ?? '' : '';
    out.push({ id: 'locked', icon: '⊘', text: `${why}travado ${s} s` });
  }
  for (const e of seat.effects) {
    const v = effectView(e.id);
    if (v.blocks) out.push({ id: e.id, icon: v.icon, text: v.text });
  }
  return out;
}
