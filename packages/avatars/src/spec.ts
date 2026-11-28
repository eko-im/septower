// Aparencia dos 10 bonequinhos (dados puros, sem Babylon nem DOM): o 3D (build.ts) e o retrato (portrait.ts)
// leem daqui. Tudo vem do texto do elenco: nenhuma foto, nenhum rosto real, nenhum dado pessoal.
// Pele: um tom unico de "boneco de vinil" para todos (nao e retrato de ninguem); quem distingue e roupa,
// cor e acessorio.
import type { CharacterId } from '@septower/shared/view';

export const TOY_SKIN = '#f3c9a4';

export type HairStyle = 'slick' | 'bun' | 'spiky' | 'swoop' | 'buzz' | 'curly';

/** Acessorios. O nome vira o nome da malha (`<id>:prop:<nome>`), o teste confere que cada um existe. */
export type PropId =
  | 'suit' | 'kpi-aura' | 'espresso'
  | 'headset-left' | 'headset-right' | 'holo-tablet'
  | 'hud-visor' | 'drone-anima' | 'drone-forge' | 'drone-advisor'
  | 'half-blazer' | 'architect-helmet'
  | 'neon-ruler' | 'turtleneck'
  | 'rgb-glasses' | 'hoverboard'
  | 'silicon-armor' | 'pg-shield' | 'hammer'
  | 'utility-belt' | 'angular-badge' | 'sql-badge'
  | 'holo-stopwatch' | 'aws-clipboard'
  | 'cyber-magnifier' | 'reopened-stamp';

export interface AvatarSpec {
  /** Camisa / tronco. */
  top: string;
  /** Calca e sapato. */
  bottom: string;
  hair: string;
  hairStyle: HairStyle;
  /** Cor do personagem (igual a CHARACTER_COLOR da arena: o teste confere). */
  accent: string;
  /** Luz dos acessorios (neon, holograma). */
  glow: string;
  /** Proporcao do corpo: largura e altura do tronco (1 = padrao). */
  build: { width: number; height: number };
  props: readonly PropId[];
  /** Uma linha: o que o boneco veste (texto do elenco). */
  look: string;
}

/** Record sem fallback: personagem novo no elenco sem boneco quebra o tsc. */
export const AVATARS: Readonly<Record<CharacterId, AvatarSpec>> = {
  suleiman: {
    top: '#1d2433', bottom: '#151a24', hair: '#3a2a1f', hairStyle: 'slick', accent: '#f5b82e', glow: '#ffd25a',
    build: { width: 1.05, height: 1 }, props: ['suit', 'kpi-aura', 'espresso'],
    look: 'terno escuro, aura dourada de KPI, xicara de espresso',
  },
  lauma: {
    top: '#2b6fd6', bottom: '#27324a', hair: '#7a3b2a', hairStyle: 'bun', accent: '#3fb6ff', glow: '#7fe3ff',
    build: { width: 0.95, height: 1 }, props: ['headset-left', 'headset-right', 'holo-tablet'],
    look: 'headset duplo, tablet holografico',
  },
  emilson: {
    top: '#1f3b2c', bottom: '#20262b', hair: '#2a2a2a', hairStyle: 'buzz', accent: '#7cf29a', glow: '#8dffb0',
    build: { width: 1, height: 1 }, props: ['hud-visor', 'drone-anima', 'drone-forge', 'drone-advisor'],
    look: 'visor HUD, 3 drones em orbita (anima, forge, advisor)',
  },
  frederico: {
    top: '#e9e4da', bottom: '#3b3f4a', hair: '#5a3a22', hairStyle: 'swoop', accent: '#ff7a45', glow: '#ffb27a',
    build: { width: 1, height: 1.05 }, props: ['half-blazer', 'architect-helmet'],
    look: 'meio blazer, meio capacete de arquiteto',
  },
  pablo: {
    top: '#0d0d10', bottom: '#0d0d10', hair: '#111114', hairStyle: 'swoop', accent: '#c58bff', glow: '#ffd04a',
    build: { width: 0.9, height: 1.05 }, props: ['turtleneck', 'neon-ruler'],
    look: 'todo de preto minimalista, regua neon dourada',
  },
  fernando: {
    top: '#ff4f8b', bottom: '#2a2f3a', hair: '#24180f', hairStyle: 'spiky', accent: '#ff4f8b', glow: '#ff66cc',
    build: { width: 0.95, height: 0.95 }, props: ['rgb-glasses', 'hoverboard'],
    look: 'oculos RGB, hoverboard',
  },
  samuel: {
    top: '#6d7a8c', bottom: '#3a414c', hair: '#3b2a20', hairStyle: 'buzz', accent: '#9aa7b8', glow: '#5fb0ff',
    build: { width: 1.3, height: 1.05 }, props: ['silicon-armor', 'pg-shield', 'hammer'],
    look: 'armadura pesada de silicio, escudo PostgreSQL, martelo',
  },
  nelcael: {
    top: '#1f6f6a', bottom: '#4a3b2a', hair: '#2b1c14', hairStyle: 'curly', accent: '#4fe0d2', glow: '#6ff5e6',
    build: { width: 1, height: 1 }, props: ['utility-belt', 'angular-badge', 'sql-badge'],
    look: 'cinto de utilidades, Angular de um lado e SQL do outro',
  },
  rogerio: {
    top: '#f0f0ea', bottom: '#2f3a4f', hair: '#6b6b6b', hairStyle: 'slick', accent: '#e8e14a', glow: '#fff27a',
    build: { width: 1.05, height: 1 }, props: ['holo-stopwatch', 'aws-clipboard'],
    look: 'cronometro holografico, prancheta com blueprint AWS',
  },
  aurelio: {
    top: '#7a1f2b', bottom: '#2a2a30', hair: '#1a1a1a', hairStyle: 'spiky', accent: '#ff3b3b', glow: '#ff6a5a',
    build: { width: 1, height: 1 }, props: ['cyber-magnifier', 'reopened-stamp'],
    look: 'lupa cibernetica, carimbo REOPENED',
  },
};

/** Hex '#rrggbb' -> [r, g, b] em 0..1. */
export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
