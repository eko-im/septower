// Dados de aparencia puros (sem Babylon): cores de personagem, paleta por tema e desenho de efeitos.
import type { CharacterId, ThemeId } from './shared.js';

/** Cor de cada personagem (HUD, raio da magia). Record sem fallback: personagem novo quebra o tsc. */
export const CHARACTER_COLOR: Readonly<Record<CharacterId, string>> = {
  suleiman: '#f5b82e', lauma: '#3fb6ff', emilson: '#7cf29a', frederico: '#ff7a45', pablo: '#c58bff',
  fernando: '#ff4f8b', samuel: '#9aa7b8', nelcael: '#4fe0d2', rogerio: '#e8e14a', aurelio: '#ff3b3b',
};

export interface ThemeLook {
  /** Ceu: topo e horizonte (rgb 0..1, valores > 1 = HDR). */
  skyTop: readonly [number, number, number];
  skyHorizon: readonly [number, number, number];
  ground: readonly [number, number, number];
  pedestal: readonly [number, number, number];
  goal: readonly [number, number, number];
  sun: readonly [number, number, number];
  /** Por grupo de material (ver GROUP_OF): metallic, roughness, emissive (multiplica a cor da instancia). */
  groups: readonly [GroupLook, GroupLook, GroupLook];
  groupNames: readonly [string, string, string];
}

export interface GroupLook {
  metallic: number;
  roughness: number;
  emissive: number;
  /** Textura procedural: 'stone' | 'wood' | 'none'. */
  grain: 'stone' | 'wood' | 'rack' | 'none';
}

export const THEMES: Readonly<Record<ThemeId, ThemeLook>> = {
  arcane: {
    skyTop: [0.05, 0.08, 0.22], skyHorizon: [1.4, 0.75, 0.45], ground: [0.16, 0.14, 0.12],
    pedestal: [0.42, 0.4, 0.38], goal: [1.8, 1.4, 0.4], sun: [1.0, 0.86, 0.7],
    groups: [
      { metallic: 0, roughness: 0.85, emissive: 0, grain: 'stone' },
      { metallic: 0, roughness: 0.6, emissive: 0, grain: 'wood' },
      { metallic: 0.1, roughness: 0.08, emissive: 0.55, grain: 'none' },
    ],
    groupNames: ['pedra', 'madeira', 'cristal'],
  },
  vek: {
    skyTop: [0.01, 0.02, 0.05], skyHorizon: [0.15, 0.3, 0.6], ground: [0.05, 0.06, 0.08],
    pedestal: [0.2, 0.22, 0.26], goal: [0.2, 1.8, 1.6], sun: [0.75, 0.85, 1.0],
    groups: [
      { metallic: 1, roughness: 0.32, emissive: 0, grain: 'rack' },
      { metallic: 0.6, roughness: 0.55, emissive: 0, grain: 'none' },
      { metallic: 0, roughness: 0.3, emissive: 1.6, grain: 'none' },
    ],
    groupNames: ['rack de metal', 'container', 'neon'],
  },
};

/** Ids de efeito que o sim manda hoje (`sim.ts` effectsOf). `stress:<id>` vai por corpo, nao por vaga. */
export type SeatEffectId = 'json-terminal' | 'crisis' | 'pixel-tremor' | 'adr-review';

/** Selo no HUD da vaga. */
export const EFFECT_BADGE: Readonly<Record<SeatEffectId, string>> = {
  'json-terminal': '{ JSON }',
  crisis: 'gestao de crise',
  'pixel-tremor': 'tremor',
  'adr-review': 'ADR em revisao',
};

/**
 * Selo de um id de efeito; null so para `stress:<id>` (desenhado no corpo).
 * Id desconhecido aparece cru, nunca some calado.
 * shortcut: string solta ate o EffectId do PR de tipos; ai vira switch exaustivo com never.
 */
export function effectBadge(id: string): string | null {
  if (id.startsWith('stress:')) return null;
  return Object.prototype.hasOwnProperty.call(EFFECT_BADGE, id) ? EFFECT_BADGE[id as SeatEffectId] : id;
}
