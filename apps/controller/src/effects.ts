// Como o controle mostra cada flag de efeito e cada trava de input. Puro; testado em test/effects.test.ts.
// Icones so do plano basico do Unicode (emoji falta em muito celular e no Chromium headless).
// Ids vindos de docs/0002-regras-de-magia.md. Id desconhecido aparece cru (nunca some).
import type { SelfSnapshot } from '@septower/shared/net';

export interface EffectView {
  icon: string;
  /** Texto curto para a tela. */
  text: string;
  /** O que o efeito tira do jogador: todos os inputs, so o hard drop, ou nada. */
  blocks: 'all' | 'hard' | null;
}

export function effectView(id: string): EffectView {
  if (id.startsWith('stress:')) return { icon: '⚠', text: 'bloco instavel', blocks: null };
  switch (id) {
    case 'json-terminal': return { icon: '{}', text: 'backend nao faz telinha', blocks: null };
    case 'crisis': return { icon: '✚', text: 'gestao de crise', blocks: null };
    case 'pixel-tremor': return { icon: '≈', text: 'torre tremendo', blocks: null };
    case 'adr-review': return { icon: '✎', text: 'ADR em revisao: sem hard drop', blocks: 'hard' };
    case 'cors': return { icon: '⇄', text: 'CORS: metade dos inputs cai', blocks: 'all' };
    case 'status-modal': return { icon: '☰', text: 'status report: inputs travados', blocks: 'all' };
    default: return { icon: '•', text: id, blocks: null };
  }
}

export interface LockReason {
  icon: string;
  text: string;
}

/** Motivos de input travado agora, so a partir do snapshot. Vazio = livre. */
export function lockReasons(seat: SelfSnapshot, tickHz: number): LockReason[] {
  const out: LockReason[] = [];
  if (seat.lockedTicks > 0) {
    const s = (Math.ceil((seat.lockedTicks / tickHz) * 10) / 10).toFixed(1);
    out.push(seat.character === 'emilson'
      ? { icon: '⊘', text: `HTTP 429: travado ${s} s` }
      : { icon: '⊘', text: `travado ${s} s` });
  }
  for (const e of seat.effects) {
    const v = effectView(e.id);
    if (v.blocks) out.push({ icon: v.icon, text: v.text });
  }
  return out;
}
