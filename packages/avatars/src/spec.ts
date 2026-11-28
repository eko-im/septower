// Aparencia dos 10 bonequinhos (dados puros, sem Babylon nem DOM): o 3D (build.ts) e o retrato (portrait.ts)
// leem daqui. Base: texto do elenco. Suleiman, Emilson, Frederico, Fernando, Samuel e Pablo tem tambem tracos
// derivados (cabelo, barba, oculos, roupa, corpo, objeto), com OK do dono: so o traco vira valor aqui,
// nenhuma foto, nome de arquivo ou dado pessoal. Continua caricatura chibi, nao retrato.
// Pele: tom de vinil, sempre dentro de SKIN_RANGE; quem nao tem traco real usa TOY_SKIN.
import type { CharacterId } from '@septower/shared/view';

export const TOY_SKIN = '#f3c9a4';
export const KNIT_STRIPES = { blue: '#b2cbd2', ivory: '#f0f1e6' } as const;

/** Faixa dos tons de pele de vinil (luminancia 0..1): nem branco de papel, nem escuro demais para ler na TV. */
export const SKIN_RANGE = { min: 0.55, max: 0.85 } as const;

export type HairStyle = 'slick' | 'bun' | 'spiky' | 'swoop' | 'buzz' | 'curly' | 'receding' | 'bald' | 'afro' | 'dreads' | 'curly-bob' | 'long-curls';

/** Acessorios. O nome vira o nome da malha (`<id>:prop:<nome>`), o teste confere que cada um existe. */
export type PropId =
  | 'suit' | 'kpi-aura' | 'espresso'
  | 'headset-left' | 'headset-right' | 'holo-tablet' | 'chevron-knit'
  | 'drone-anima' | 'drone-forge' | 'drone-advisor'
  | 'thin-glasses' | 'goatee' | 'grey-temples' | 'hoodie'
  | 'plaid-shirt' | 'wired-earbuds' | 'stubble'
  | 'retro-pc'
  | 'thick-glasses' | 'round-glasses' | 'short-beard' | 'full-beard' | 'mustache' | 'grey-flecks'
  | 'earring' | 'muscles' | 'shirt-collar'
  | 'half-blazer' | 'architect-helmet'
  | 'neon-ruler' | 'turtleneck'
  | 'rgb-glasses' | 'hoverboard'
  | 'silicon-armor' | 'pg-shield' | 'hammer'
  | 'utility-belt' | 'angular-badge' | 'sql-badge'
  | 'holo-stopwatch' | 'aws-clipboard'
  | 'cyber-magnifier' | 'reopened-stamp'
  | 'cap' | 'pendant' | 'lasso'
  | 'sunglasses' | 'red-lipstick' | 'gold-necklaces' | 'gold-rings';

export interface AvatarSpec {
  /** Camisa / tronco. */
  top: string;
  /** Calca e sapato. */
  bottom: string;
  hair: string;
  hairStyle: HairStyle;
  /** Cor da barba, bigode e cavanhaque (sem o campo: cor do cabelo). */
  beard?: string;
  /** Pele (dentro de SKIN_RANGE). */
  skin: string;
  /** Cor do personagem (igual a CHARACTER_COLOR da arena: o teste confere). */
  accent: string;
  /** Luz dos acessorios (neon, holograma). */
  glow: string;
  /** Proporcao do corpo: largura e altura do tronco (1 = padrao). */
  build: { width: number; height: number };
  props: readonly PropId[];
  /** Pose parado propria (sem o campo: bracos soltos). */
  idle?: 'hands-on-hips';
  /** Uma linha: o que o boneco veste (texto do elenco). */
  look: string;
}

/** Record sem fallback: personagem novo no elenco sem boneco quebra o tsc. */
export const AVATARS: Readonly<Record<CharacterId, AvatarSpec>> = {
  suleiman: {
    // Traco real: careca, oculos pretos grossos, cavanhaque curto branco/grisalho, pele clara-media. PC bege antigo (OK do dono).
    top: '#1d2433', bottom: '#151a24', hair: '#2a1f18', hairStyle: 'bald', beard: '#dcd8d0', skin: '#d9a27c', accent: '#f5b82e', glow: '#ffd25a',
    build: { width: 1.05, height: 1 }, props: ['suit', 'kpi-aura', 'espresso', 'retro-pc', 'thick-glasses', 'goatee'],
    look: 'careca, oculos pretos grossos, cavanhaque grisalho, terno escuro, aura dourada de KPI, xicara de espresso, PC bege antigo',
  },
  lauma: {
    top: '#82c7ad', bottom: '#477f59', hair: '#2a1c14', hairStyle: 'curly-bob', skin: TOY_SKIN, accent: '#3fb6ff', glow: '#7fe3ff',
    build: { width: 0.95, height: 1 }, props: ['chevron-knit', 'headset-left', 'headset-right', 'holo-tablet', 'thin-glasses'], idle: 'hands-on-hips',
    look: 'cachos escuros nos ombros, óculos finos, malha menta com faixas em V, calça verde, headset duplo e tablet holográfico',
  },
  emilson: {
    // Traco real: oculos finos retangulares, cabelo escuro curto, barba com fios grisalhos, camisa clara.
    top: '#e8e4d8', bottom: '#5a5f66', hair: '#2e2a27', hairStyle: 'buzz', beard: '#4a4540', skin: '#e6b48c', accent: '#7cf29a', glow: '#8dffb0',
    build: { width: 1, height: 1 },
    props: ['shirt-collar', 'thin-glasses', 'short-beard', 'grey-flecks', 'drone-anima', 'drone-forge', 'drone-advisor'],
    look: 'camisa clara, oculos finos, barba grisalha, 3 drones em orbita (anima, forge, advisor)',
  },
  frederico: {
    // Traco real: cabelo com entradas, barba curta escura, camiseta laranja, corpo robusto, fone com fio.
    top: '#e8742c', bottom: '#3b3f4a', hair: '#4a3020', hairStyle: 'receding', beard: '#2e2018', skin: '#efc19a', accent: '#ff7a45', glow: '#ffb27a',
    build: { width: 1.2, height: 0.95 }, props: ['short-beard', 'wired-earbuds', 'half-blazer', 'architect-helmet'],
    look: 'camiseta laranja, barba curta, fone com fio, meio blazer, meio capacete de arquiteto',
  },
  pablo: {
    // Traco real: cachos castanho-claros, bigode, brinco pequeno.
    top: '#0d0d10', bottom: '#0d0d10', hair: '#9a6b43', hairStyle: 'curly', beard: '#7d5535', skin: TOY_SKIN, accent: '#c58bff', glow: '#ffd04a',
    build: { width: 0.9, height: 1.05 }, props: ['turtleneck', 'neon-ruler', 'mustache', 'earring'],
    look: 'cachos claros, bigode, brinco, todo de preto minimalista, regua neon dourada',
  },
  fernando: {
    // Traco real: cabelo cacheado escuro volumoso, oculos, barba cheia preta, camiseta preta.
    top: '#16161a', bottom: '#2a2f3a', hair: '#1c140e', hairStyle: 'afro', beard: '#111111', skin: TOY_SKIN, accent: '#ff4f8b', glow: '#ff66cc',
    build: { width: 0.95, height: 0.95 }, props: ['rgb-glasses', 'full-beard', 'hoverboard'],
    look: 'cabelo cacheado volumoso, barba cheia, camiseta preta, oculos RGB, hoverboard',
  },
  samuel: {
    // Traco real: dreads longos, oculos, barba, baixo e muito musculoso.
    top: '#6d7a8c', bottom: '#3a414c', hair: '#2a1d16', hairStyle: 'dreads', skin: TOY_SKIN, accent: '#9aa7b8', glow: '#5fb0ff',
    build: { width: 1.45, height: 0.85 }, props: ['silicon-armor', 'pg-shield', 'hammer', 'round-glasses', 'full-beard', 'muscles'],
    look: 'dreads longos, oculos, barba, muito musculoso, armadura pesada de silicio, escudo PostgreSQL, martelo',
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
  rafael: {
    // Traco real: bone escuro, barba escura com fios grisalhos, camiseta oliva, pingente fino. Laco de vaqueiro na mao.
    top: '#5f6b34', bottom: '#2f3a4a', hair: '#2a1f18', hairStyle: 'buzz', beard: '#2b211a', skin: TOY_SKIN, accent: '#c8873a', glow: '#ffc27a',
    build: { width: 1.12, height: 1.04 }, props: ['cap', 'short-beard', 'grey-flecks', 'pendant', 'lasso'],
    look: 'bone escuro, barba escura grisalha, camiseta oliva, pingente fino, laco de vaqueiro',
  },
  rose: {
    // Traco real: cachos loiros longos, oculos escuros, batom vermelho, colares e aneis dourados.
    top: '#7a3f8f', bottom: '#2b2438', hair: '#e0bf6a', hairStyle: 'long-curls', skin: TOY_SKIN, accent: '#f7a8d0', glow: '#ffd1e8',
    build: { width: 0.94, height: 0.96 }, props: ['sunglasses', 'red-lipstick', 'gold-necklaces', 'gold-rings'],
    look: 'cachos loiros longos, oculos escuros, batom vermelho, colares e aneis dourados',
  },
};

/** Hex '#rrggbb' -> [r, g, b] em 0..1. */
export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
