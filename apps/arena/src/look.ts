// Dados de aparencia puros (sem Babylon): cores de personagem, paleta por tema e desenho de efeitos.
import type { CharacterId, EffectBase } from '@septower/shared/view';
import type { ThemeId } from './shared.js';

/**
 * Cor de cada personagem (HUD, raio da magia). Record sem fallback: personagem novo quebra o tsc. Tambem e texto (nome no
 * HUD e no resultado, fundo do MAGIA PRONTA): 3:1 ou mais no escuro e sob o texto escuro da pilula (arena.test.ts).
 */
export const CHARACTER_COLOR: Readonly<Record<CharacterId, string>> = {
  dorval: '#f5b82e', brisa: '#3fb6ff', tavio: '#7cf29a', hugo: '#ff7a45', ivo: '#c58bff',
  zeno: '#ff4f8b', bento: '#9aa7b8', otto: '#4fe0d2', dimas: '#e8e14a', ciro: '#ff3b3b',
  jonas: '#c8873a', yara: '#f7a8d0',
  nilo: '#7a5cff', lia: '#2bb673', rita: '#3d5afe', ari: '#00e5ff',
  vera: '#fff3c4', felix: '#9ccc3d', gilda: '#2e7d32', pedro: '#c6ff00',
  olga: '#b5179e', mara: '#e65100', raul: '#1565c0', caio: '#8d6e63',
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
  /** Textura procedural. */
  grain: 'stone' | 'wood' | 'rack' | 'none';
  /** Multiplica a cor da instancia (> 1 = HDR, o bloom pega). Com `unlit`, a peca e a propria luz (neon). */
  boost: number;
  unlit: boolean;
}

export const THEMES: Readonly<Record<ThemeId, ThemeLook>> = {
  arcane: {
    skyTop: [0.14, 0.12, 0.42], skyHorizon: [1.3, 0.72, 0.5], ground: [0.2, 0.17, 0.14],
    pedestal: [0.42, 0.4, 0.38], goal: [1.8, 1.4, 0.4], sun: [1.0, 0.86, 0.7],
    groups: [
      { metallic: 0, roughness: 0.85, emissive: 0, grain: 'stone', boost: 1.15, unlit: false },
      { metallic: 0, roughness: 0.6, emissive: 0, grain: 'wood', boost: 1.15, unlit: false },
      { metallic: 0.2, roughness: 0.05, emissive: 0, grain: 'none', boost: 1.9, unlit: true },
    ],
    groupNames: ['pedra', 'madeira', 'cristal'],
  },
  datacenter: {
    skyTop: [0.02, 0.03, 0.1], skyHorizon: [0.2, 0.35, 0.7], ground: [0.06, 0.07, 0.09],
    pedestal: [0.2, 0.22, 0.26], goal: [0.2, 1.8, 1.6], sun: [0.75, 0.85, 1.0],
    groups: [
      { metallic: 0.75, roughness: 0.38, emissive: 0, grain: 'rack', boost: 1.7, unlit: false },
      { metallic: 0.4, roughness: 0.55, emissive: 0, grain: 'rack', boost: 1.5, unlit: false },
      { metallic: 0, roughness: 0.3, emissive: 0, grain: 'none', boost: 3, unlit: true },
    ],
    groupNames: ['rack de metal', 'container', 'neon'],
  },
};

/** Tinta na torre inteira da vaga. */
export type Tint = 'gray' | 'dim' | 'jelly';

export interface EffectVisual {
  /** Selo no HUD da vaga (vazio = o desenho e so no corpo). */
  badge: string;
  tint: Tint | null;
  /** true = desenhado no corpo (cor vermelha), nao na vaga. */
  onBody: boolean;
}

/**
 * Desenho de cada efeito (docs/0002). Switch exaustivo: id novo em EFFECT_IDS sem desenho quebra o tsc.
 */
export function effectVisual(base: EffectBase): EffectVisual {
  const v = (badge: string, tint: Tint | null = null, onBody = false): EffectVisual => ({ badge, tint, onBody });
  switch (base) {
    case 'json-terminal': return v('{ JSON }', 'gray');
    case 'crisis': return v('Gestão de Crise');
    case 'pixel-tremor': return v('Pixel tremendo');
    case 'adr-review': return v('ADR em revisão');
    case 'stress': return v('', null, true);
    case 'rotation-lock': return v('Giro travado');
    case 'fake-preview': return v('Prévia falsa');
    case 'low-contrast': return v('Sem contraste', 'dim');
    case 'z-index': return v('z-index');
    case 'bridge': return v('Ponte');
    case 'cors': return v('CORS');
    case 'laser': return v('Linha-guia');
    case 'status-modal': return v('Status Report?');
    case 'context-switch': return v('Esq/dir invertido');
    case 'quality-gate': return v('Quality Gate');
    case 'jelly': return v('Gelatina', 'jelly');
    default: {
      const never: never = base;
      return never;
    }
  }
}
