// Aparencia dos bonequinhos do elenco (dados puros, sem Babylon nem DOM): o 3D (build.ts) e o retrato (portrait.ts)
// leem daqui. Base: texto do elenco. Personagens ficticios: nenhum traco vem de foto ou de pessoa real.
// Continua caricatura chibi, nao retrato.
// Pele: tom de vinil unico (TOY_SKIN), dentro de SKIN_RANGE.
import type { CharacterId } from '@septower/shared/view';

export const TOY_SKIN = '#f3c9a4';
export const KNIT_STRIPES = { mustard: '#e0b040', cream: '#f6efd8' } as const;

/** Faixa dos tons de pele de vinil (luminancia 0..1): nem branco de papel, nem escuro demais para ler na TV. */
export const SKIN_RANGE = { min: 0.55, max: 0.85 } as const;

export type HairStyle = 'slick' | 'bun' | 'spiky' | 'swoop' | 'buzz' | 'curly' | 'receding' | 'bald' | 'afro' | 'dreads' | 'curly-bob' | 'long-curls' | 'robot';

/** Acessorios. O nome vira o nome da malha (`<id>:prop:<nome>`), o teste confere que cada um existe. */
export type PropId =
  | 'suit' | 'kpi-aura' | 'espresso'
  | 'headset-left' | 'headset-right' | 'holo-tablet' | 'chevron-knit'
  | 'drone-scout' | 'drone-builder' | 'drone-critic'
  | 'thin-glasses' | 'goatee' | 'grey-temples' | 'hoodie'
  | 'plaid-shirt' | 'wired-earbuds' | 'stubble'
  | 'retro-pc'
  | 'thick-glasses' | 'round-glasses' | 'short-beard' | 'full-beard' | 'mustache' | 'grey-flecks'
  | 'earring' | 'muscles' | 'shirt-collar'
  | 'half-blazer' | 'architect-helmet'
  | 'neon-ruler' | 'turtleneck'
  | 'rgb-glasses' | 'hoverboard'
  | 'silicon-armor' | 'db-shield' | 'hammer'
  | 'utility-belt' | 'ui-badge' | 'sql-badge'
  | 'holo-stopwatch' | 'blueprint-clipboard'
  | 'cyber-magnifier' | 'reopened-stamp'
  | 'cap' | 'pendant' | 'cable-reel'
  | 'sunglasses' | 'red-lipstick' | 'gold-necklaces' | 'gold-rings'
  | 'solution-diagram' | 'req-scroll' | 'headset' | 'support-ticket' | 'chest-panel' | 'typing-bubble'
  | 'folder-stack' | 'calculator' | 'ear-pencil' | 'ledger-book' | 'barcode-slip'
  | 'law-code' | 'scales-pin' | 'id-lanyard' | 'survey-board' | 'necktie' | 'smartphone' | 'sample-case';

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
  dorval: {
    top: '#1d2433', bottom: '#151a24', hair: '#8f8f93', hairStyle: 'slick', skin: TOY_SKIN, accent: '#f5b82e', glow: '#ffd25a',
    build: { width: 1.05, height: 1 }, props: ['suit', 'kpi-aura', 'espresso', 'round-glasses', 'stubble'],
    look: 'cabelo grisalho penteado, oculos redondos, barba por fazer, terno escuro, aura dourada de KPI, xicara de espresso',
  },
  brisa: {
    top: '#e8826a', bottom: '#2a3550', hair: '#b5532a', hairStyle: 'bun', skin: TOY_SKIN, accent: '#3fb6ff', glow: '#7fe3ff',
    build: { width: 0.95, height: 1 }, props: ['chevron-knit', 'headset-left', 'headset-right', 'holo-tablet'], idle: 'hands-on-hips',
    look: 'coque ruivo, malha coral com faixas em V, calça azul-marinho, headset duplo e tablet holográfico',
  },
  tavio: {
    top: '#3a5a78', bottom: '#5a5f66', hair: '#6b4a2e', hairStyle: 'swoop', skin: TOY_SKIN, accent: '#7cf29a', glow: '#8dffb0',
    build: { width: 1, height: 1 },
    props: ['hoodie', 'stubble', 'drone-scout', 'drone-builder', 'drone-critic'],
    look: 'topete castanho, barba por fazer, moletom azul, 3 drones em orbita (batedor, construtor, critico)',
  },
  hugo: {
    top: '#2f5fa8', bottom: '#3b3f4a', hair: '#b08a5a', hairStyle: 'buzz', skin: TOY_SKIN, accent: '#ff7a45', glow: '#ffb27a',
    build: { width: 1.2, height: 0.95 }, props: ['thin-glasses', 'half-blazer', 'architect-helmet'],
    look: 'cabelo raspado claro, oculos finos, camiseta azul, meio blazer, meio capacete de arquiteto',
  },
  ivo: {
    top: '#0d0d10', bottom: '#0d0d10', hair: '#141414', hairStyle: 'spiky', skin: TOY_SKIN, accent: '#c58bff', glow: '#ffd04a',
    build: { width: 0.9, height: 1.05 }, props: ['turtleneck', 'neon-ruler', 'stubble'],
    look: 'cabelo espetado preto, barba por fazer, todo de preto minimalista, regua neon dourada',
  },
  zeno: {
    top: '#d9a21f', bottom: '#2a2f3a', hair: '#a8462a', hairStyle: 'curly', beard: '#7a3a20', skin: TOY_SKIN, accent: '#ff4f8b', glow: '#ff66cc',
    build: { width: 0.95, height: 0.95 }, props: ['rgb-glasses', 'goatee', 'hoverboard'],
    look: 'cachos curtos ruivos, cavanhaque, camiseta mostarda, oculos RGB, hoverboard',
  },
  bento: {
    top: '#6d7a8c', bottom: '#3a414c', hair: '#e6c56a', hairStyle: 'dreads', beard: '#9a4a26', skin: TOY_SKIN, accent: '#9aa7b8', glow: '#5fb0ff',
    build: { width: 1.45, height: 0.95 }, props: ['silicon-armor', 'db-shield', 'hammer', 'short-beard', 'muscles'],
    look: 'dreads longos loiros, barba curta ruiva, muito musculoso, armadura pesada de silicio, escudo de banco de dados, martelo',
  },
  otto: {
    top: '#5a3a8a', bottom: '#4a3b2a', hair: '#2b1c14', hairStyle: 'slick', skin: TOY_SKIN, accent: '#4fe0d2', glow: '#6ff5e6',
    build: { width: 1, height: 1 }, props: ['utility-belt', 'ui-badge', 'sql-badge', 'goatee'],
    look: 'cabelo penteado para tras, cavanhaque, cinto de utilidades, selo de interface de um lado e de banco do outro',
  },
  dimas: {
    top: '#4a5a70', bottom: '#2f3a4f', hair: '#6b4a2e', hairStyle: 'spiky', skin: TOY_SKIN, accent: '#e8e14a', glow: '#fff27a',
    build: { width: 1.05, height: 1 }, props: ['holo-stopwatch', 'blueprint-clipboard', 'mustache'],
    look: 'cabelo espetado castanho, bigode, cronometro holografico, prancheta com planta azul',
  },
  ciro: {
    top: '#5f6b34', bottom: '#2a2a30', hair: '#b5532a', hairStyle: 'swoop', skin: TOY_SKIN, accent: '#ff3b3b', glow: '#ff6a5a',
    build: { width: 1, height: 1 }, props: ['cyber-magnifier', 'reopened-stamp', 'round-glasses'],
    look: 'topete ruivo, oculos redondos, lupa cibernetica, carimbo REOPENED',
  },
  jonas: {
    top: '#b5562e', bottom: '#2f3a4a', hair: '#2a1f18', hairStyle: 'curly', beard: '#2b211a', skin: TOY_SKIN, accent: '#c8873a', glow: '#ffc27a',
    build: { width: 1.12, height: 1.04 }, props: ['mustache', 'cable-reel'],
    look: 'cachos escuros, bigode, camiseta telha, rolo de cabo de rede',
  },
  yara: {
    top: '#1f5a63', bottom: '#2b2438', hair: '#1c2233', hairStyle: 'long-curls', skin: TOY_SKIN, accent: '#f7a8d0', glow: '#ffd1e8',
    build: { width: 0.94, height: 0.96 }, props: ['thin-glasses', 'gold-necklaces', 'gold-rings'],
    look: 'cachos longos escuros, oculos finos, camisa petroleo, colares e aneis dourados',
  },
  // Forca do Hugo (mesmo corpo e meio blazer): cabelo volumoso escuro, camisa verde, oculos redondos e diagrama de solucao.
  nilo: {
    top: '#2e6b4f', bottom: '#3b3f4a', hair: '#2b1f17', hairStyle: 'afro', skin: TOY_SKIN, accent: '#7a5cff', glow: '#b9a8ff',
    build: { width: 1.2, height: 0.95 }, props: ['half-blazer', 'round-glasses', 'solution-diagram'],
    look: 'cabelo volumoso escuro, oculos redondos, camisa verde, meio blazer, diagrama de solucao holografico',
  },
  // Forca do Ciro (mesmo corpo, calca e oculos redondos): chanel cacheado castanho, blusa ameixa e lista de requisitos.
  lia: {
    top: '#8a4f7d', bottom: '#2a2a30', hair: '#3a2418', hairStyle: 'curly-bob', skin: TOY_SKIN, accent: '#2bb673', glow: '#7ff0b4',
    build: { width: 1, height: 1 }, props: ['round-glasses', 'req-scroll'],
    look: 'chanel cacheado castanho, oculos redondos, blusa ameixa, lista de requisitos desenrolada',
  },
  // Nova: coque escuro, camisa creme e headset com microfone. Nada dos cabos do Jonas.
  rita: {
    top: '#f2e8d5', bottom: '#3a3f58', hair: '#24170f', hairStyle: 'bun', skin: TOY_SKIN, accent: '#3d5afe', glow: '#8c9eff',
    build: { width: 0.92, height: 1.02 }, props: ['headset', 'support-ticket'],
    look: 'coque escuro, camisa creme, headset com microfone, chamado resolvido na mao',
  },
  // Novo: o proprio bot (nao o domador de drones do Tavio): cabeca de robo com antena, painel de LEDs e balao de digitando.
  ari: {
    top: '#dfe6ee', bottom: '#4a5568', hair: '#a7b4c6', hairStyle: 'robot', skin: TOY_SKIN, accent: '#00e5ff', glow: '#9ff6ff',
    build: { width: 1.08, height: 0.93 }, props: ['chest-panel', 'typing-bubble'],
    look: 'cabeca de robo com antena, painel de LEDs no peito, balao de digitando',
  },
  // Administrativo: coque grisalho, oculos de armacao grossa e a pilha de pastas (tudo em tres vias).
  vera: {
    top: '#b9a6d6', bottom: '#3b3550', hair: '#9e9e9e', hairStyle: 'bun', skin: TOY_SKIN, accent: '#fff3c4', glow: '#fffbe6',
    build: { width: 0.98, height: 1.08 }, props: ['thick-glasses', 'folder-stack'],
    look: 'coque grisalho, oculos de armacao grossa, pilha de pastas no braco',
  },
  // Financeiro: entradas na testa, colarinho branco e a calculadora na mao (o caixa fecha no centavo).
  felix: {
    top: '#f4f6f1', bottom: '#2f3b2a', hair: '#5d4037', hairStyle: 'receding', skin: TOY_SKIN, accent: '#9ccc3d', glow: '#d7f5a0',
    build: { width: 1.02, height: 0.97 }, props: ['shirt-collar', 'calculator'],
    look: 'entradas na testa, colarinho branco, calculadora na mao',
  },
  // Contabil: chanel cacheado prateado, lapis atras da orelha e o livro-razao verde na mao.
  gilda: {
    top: '#7b3f4f', bottom: '#2b2a33', hair: '#d4d4d8', hairStyle: 'curly-bob', skin: TOY_SKIN, accent: '#2e7d32', glow: '#a5d6a7',
    build: { width: 1.1, height: 1.06 }, props: ['ear-pencil', 'ledger-book'],
    look: 'chanel cacheado prateado, lapis atras da orelha, livro-razao verde na mao',
  },
  // Contas a pagar: cabelo raspado, bone escuro e o boleto com codigo de barras na mao.
  pedro: {
    top: '#37474f', bottom: '#1f2a30', hair: '#3b2a20', hairStyle: 'buzz', skin: TOY_SKIN, accent: '#c6ff00', glow: '#eeff9e',
    build: { width: 1.06, height: 1.02 }, props: ['cap', 'barcode-slip'],
    look: 'cabelo raspado, bone escuro, boleto com codigo de barras na mao',
  },
  // Juridico: cabelo preto liso penteado, blazer grafite, broche de balanca no peito e o codigo de leis grosso na mao.
  olga: {
    top: '#2f3140', bottom: '#24242e', hair: '#151418', hairStyle: 'slick', skin: TOY_SKIN, accent: '#b5179e', glow: '#f48fe0',
    build: { width: 0.9, height: 1.24 }, props: ['scales-pin', 'law-code'],
    look: 'cabelo preto liso penteado, blazer grafite, broche de balanca no peito, codigo de leis grosso na mao',
  },
  // RH: cachos longos acobreados, camisa creme, cracha no cordao laranja e a prancheta da pesquisa de clima com as carinhas.
  mara: {
    top: '#f3e5d0', bottom: '#3e4a5c', hair: '#8a4b22', hairStyle: 'long-curls', skin: TOY_SKIN, accent: '#e65100', glow: '#ffab40',
    build: { width: 0.96, height: 1.14 }, props: ['id-lanyard', 'survey-board'],
    look: 'cachos longos acobreados, camisa creme, cracha no cordao laranja, prancheta da pesquisa de clima com carinhas',
  },
  // Comercial: topete castanho escuro, camisa azul-clara, gravata azul e o celular sempre na mao.
  raul: {
    top: '#d6e4f5', bottom: '#2b3442', hair: '#2a1d14', hairStyle: 'swoop', skin: TOY_SKIN, accent: '#1565c0', glow: '#64b5f6',
    build: { width: 1.04, height: 1.08 }, props: ['necktie', 'smartphone'],
    look: 'topete castanho escuro, camisa azul-clara, gravata azul, celular sempre na mao',
  },
  // Representante: cabelo curto grisalho, oculos escuros, camisa polo mostarda e a mala de amostras de couro na mao.
  caio: {
    top: '#d9a441', bottom: '#4e4a42', hair: '#8a8a8a', hairStyle: 'buzz', skin: TOY_SKIN, accent: '#6d4c41', glow: '#ffcc80',
    build: { width: 1.1, height: 1.0 }, props: ['sunglasses', 'sample-case'],
    look: 'cabelo curto grisalho, oculos escuros, camisa polo mostarda, mala de amostras de couro na mao',
  },
};

/** Hex '#rrggbb' -> [r, g, b] em 0..1. */
export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
