// Aparencia dos 10 bonequinhos (dados puros, sem Babylon nem DOM): o 3D (build.ts) e o retrato (portrait.ts)
// leem daqui. Base: texto do elenco. Emilson, Frederico e Suleiman tem tambem tracos derivados (cabelo,
// barba, oculos, tom de pele, roupa, objeto), com OK do dono e do time: so o traco vira valor aqui,
// nenhuma foto, nome de arquivo ou dado pessoal. Continua caricatura chibi, nao retrato.
// Pele: tom de vinil, sempre dentro de SKIN_RANGE; quem nao tem traco real usa TOY_SKIN.
import type { CharacterId } from '@septower/shared/view';

export const TOY_SKIN = '#f3c9a4';

/** Faixa dos tons de pele de vinil (luminancia 0..1): nem branco de papel, nem escuro demais para ler na TV. */
export const SKIN_RANGE = { min: 0.55, max: 0.85 } as const;

export type HairStyle = 'slick' | 'bun' | 'spiky' | 'swoop' | 'buzz' | 'curly' | 'receding';

/** Acessorios. O nome vira o nome da malha (`<id>:prop:<nome>`), o teste confere que cada um existe. */
export type PropId =
  | 'suit' | 'kpi-aura' | 'espresso'
  | 'headset-left' | 'headset-right' | 'holo-tablet'
  | 'drone-anima' | 'drone-forge' | 'drone-advisor'
  | 'thin-glasses' | 'goatee' | 'grey-temples' | 'hoodie'
  | 'plaid-shirt' | 'wired-earbuds' | 'stubble'
  | 'retro-pc'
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
  /** Pele (dentro de SKIN_RANGE). */
  skin: string;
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
    // Traco real (confianca baixa): cabelo escuro curto, pele media, camisa clara, PC antigo da era Cobol.
    top: '#1d2433', bottom: '#151a24', hair: '#2a1f18', hairStyle: 'slick', skin: '#d9a27c', accent: '#f5b82e', glow: '#ffd25a',
    build: { width: 1.05, height: 1 }, props: ['suit', 'kpi-aura', 'espresso', 'retro-pc'],
    look: 'terno escuro, aura dourada de KPI, xicara de espresso, PC bege antigo',
  },
  lauma: {
    top: '#2b6fd6', bottom: '#27324a', hair: '#7a3b2a', hairStyle: 'bun', skin: TOY_SKIN, accent: '#3fb6ff', glow: '#7fe3ff',
    build: { width: 0.95, height: 1 }, props: ['headset-left', 'headset-right', 'holo-tablet'],
    look: 'headset duplo, tablet holografico',
  },
  emilson: {
    // Traco real (confianca alta): cabelo escuro curto grisalho, cavanhaque grisalho, oculos finos, moletom mostarda.
    top: '#d39a2c', bottom: '#5a5f66', hair: '#2e2a27', hairStyle: 'buzz', skin: '#e6b48c', accent: '#7cf29a', glow: '#8dffb0',
    build: { width: 1, height: 1 },
    props: ['hoodie', 'thin-glasses', 'goatee', 'grey-temples', 'drone-anima', 'drone-forge', 'drone-advisor'],
    look: 'moletom mostarda, oculos finos, cavanhaque grisalho, 3 drones em orbita (anima, forge, advisor)',
  },
  frederico: {
    // Traco real (confianca alta): cabelo castanho curto com entradas, barba por fazer, sem oculos,
    // camisa xadrez vinho e azul, fone com fio.
    top: '#2b3556', bottom: '#3b3f4a', hair: '#4a3020', hairStyle: 'receding', skin: '#efc19a', accent: '#ff7a45', glow: '#ffb27a',
    build: { width: 1, height: 1.05 }, props: ['plaid-shirt', 'stubble', 'wired-earbuds', 'half-blazer', 'architect-helmet'],
    look: 'camisa xadrez, barba por fazer, fone com fio, meio blazer, meio capacete de arquiteto',
  },
  pablo: {
    top: '#0d0d10', bottom: '#0d0d10', hair: '#111114', hairStyle: 'swoop', skin: TOY_SKIN, accent: '#c58bff', glow: '#ffd04a',
    build: { width: 0.9, height: 1.05 }, props: ['turtleneck', 'neon-ruler'],
    look: 'todo de preto minimalista, regua neon dourada',
  },
  fernando: {
    top: '#ff4f8b', bottom: '#2a2f3a', hair: '#24180f', hairStyle: 'spiky', skin: TOY_SKIN, accent: '#ff4f8b', glow: '#ff66cc',
    build: { width: 0.95, height: 0.95 }, props: ['rgb-glasses', 'hoverboard'],
    look: 'oculos RGB, hoverboard',
  },
  samuel: {
    top: '#6d7a8c', bottom: '#3a414c', hair: '#3b2a20', hairStyle: 'buzz', skin: TOY_SKIN, accent: '#9aa7b8', glow: '#5fb0ff',
    build: { width: 1.3, height: 1.05 }, props: ['silicon-armor', 'pg-shield', 'hammer'],
    look: 'armadura pesada de silicio, escudo PostgreSQL, martelo',
  },
  nelcael: {
    top: '#1f6f6a', bottom: '#4a3b2a', hair: '#2b1c14', hairStyle: 'curly', skin: TOY_SKIN, accent: '#4fe0d2', glow: '#6ff5e6',
    build: { width: 1, height: 1 }, props: ['utility-belt', 'angular-badge', 'sql-badge'],
    look: 'cinto de utilidades, Angular de um lado e SQL do outro',
  },
  rogerio: {
    top: '#f0f0ea', bottom: '#2f3a4f', hair: '#6b6b6b', hairStyle: 'slick', skin: TOY_SKIN, accent: '#e8e14a', glow: '#fff27a',
    build: { width: 1.05, height: 1 }, props: ['holo-stopwatch', 'aws-clipboard'],
    look: 'cronometro holografico, prancheta com blueprint AWS',
  },
  aurelio: {
    top: '#7a1f2b', bottom: '#2a2a30', hair: '#1a1a1a', hairStyle: 'spiky', skin: TOY_SKIN, accent: '#ff3b3b', glow: '#ff6a5a',
    build: { width: 1, height: 1 }, props: ['cyber-magnifier', 'reopened-stamp'],
    look: 'lupa cibernetica, carimbo REOPENED',
  },
  // Boneco provisorio: acessorios que ja existem, so para o elenco de 12 montar. O boneco proprio vem em outro PR.
  rafael: {
    top: '#6b3e1f', bottom: '#2f3a4a', hair: '#3a2a1c', hairStyle: 'buzz', skin: TOY_SKIN, accent: '#c8873a', glow: '#ffc27a',
    build: { width: 1.12, height: 1.04 }, props: ['plaid-shirt', 'utility-belt'],
    look: 'provisorio: camisa xadrez, cinto de utilidades',
  },
  rose: {
    top: '#7a3f8f', bottom: '#2b2438', hair: '#4a2b1f', hairStyle: 'curly', skin: TOY_SKIN, accent: '#f7a8d0', glow: '#ffd1e8',
    build: { width: 0.94, height: 0.96 }, props: ['half-blazer', 'holo-tablet'],
    look: 'provisorio: blazer curto, tablet holografico',
  },
};

/** Hex '#rrggbb' -> [r, g, b] em 0..1. */
export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
