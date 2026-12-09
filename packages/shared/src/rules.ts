/** SSOT de temas, dificuldades, episodios e modos. */
import type { CharacterId, Modifiers } from './roster.js';

export type ThemeId = 'arcane' | 'vek';
export type DifficultyId = 'INTERN' | 'PLENO' | 'STAFF' | 'FRIDAY_18H';
export type ModeId = 'RACE' | 'SURVIVAL' | 'PUZZLE';
export type EpisodeId = 1 | 2 | 3 | 4;

export interface Difficulty {
  id: DifficultyId;
  /** true = 2.5D (z travado); false = plinto 3D real. */
  lockZ: boolean;
  rotationAxes: readonly ('x' | 'y' | 'z')[];
  fallSpeedMul: number;
  /** Queda so na RACE desta dificuldade, no lugar de fallSpeedMul (o deficit do personagem vale por cima). */
  raceFallSpeedMul?: number;
  windMul: number;
  /** Economia de magia da RACE nesta dificuldade, por cima de MODES.RACE (corrida 3D dura ~40 s, nao ~13 s). */
  raceMagic?: Readonly<Pick<ModeRules, 'startCharges' | 'chargePerLand' | 'magicCooldownSeconds'>>;
  /** Meta da RACE nesta dificuldade, por cima de MODES.RACE.goalHeight. */
  raceGoalHeight?: number;
  /** Numeros de personagem trocados so na RACE desta dificuldade, por cima de roster.ts. */
  raceCharacterMods?: Readonly<Partial<Record<CharacterId, Readonly<Partial<Modifiers>>>>>;
  /** Economia de magia da PUZZLE nesta dificuldade, por cima de MODES.PUZZLE. */
  puzzleMagic?: Readonly<Partial<Pick<ModeRules, 'startCharges' | 'chargePerLand' | 'magicCooldownSeconds'>>>;
  /** Economia de magia da SURVIVAL nesta dificuldade, por cima de MODES.SURVIVAL. */
  survivalMagic?: Readonly<Partial<Pick<ModeRules, 'startCharges' | 'chargePerLand' | 'magicCooldownSeconds'>>>;
  /** Vidas da SURVIVAL e da PUZZLE nesta dificuldade, por cima de MODES[mode].lives. */
  modeLives?: Readonly<Partial<Record<'SURVIVAL' | 'PUZZLE', number>>>;
  /** Blocos perdidos que o Quality Gate do Aurelio perdoa na PUZZLE desta dificuldade, por cima de SUPREME.aurelio. */
  puzzleQualityGateBlocks?: number;
  /** Blocos perdidos que o Quality Gate do Aurelio perdoa na SURVIVAL desta dificuldade, por cima de SUPREME.aurelio. */
  survivalQualityGateBlocks?: number;
  /** Segundos da viga (light do Nelcael) na PUZZLE desta dificuldade, por cima de SUPREME.nelcael. */
  puzzleBridgeSeconds?: number;
  /** false = a light do Emilson (corrige o bloco mais torto) nao faz nada na PUZZLE desta dificuldade. */
  puzzleSwarmFix?: boolean;
  /** false = a light do Emilson nao faz nada na SURVIVAL desta dificuldade. */
  survivalSwarmFix?: boolean;
  /** Segundos da viga (light do Nelcael) na SURVIVAL desta dificuldade, por cima de SUPREME.nelcael. */
  survivalBridgeSeconds?: number;
  /** Vidas da SURVIVAL desta dificuldade com 6 vagas, por cima de modeLives e MODES.SURVIVAL.lives. */
  survivalLives6p?: number;
  /** Vidas da SURVIVAL desta dificuldade com 7 vagas, por cima de modeLives e MODES.SURVIVAL.lives. */
  survivalLives7p?: number;
  /** Duelo final da SURVIVAL desta dificuldade com 6 ou 7 vagas (sobram 2 torres): vidas no maximo e queda mais rapida. */
  survivalDuel7p?: Readonly<{ lives?: number; fallSpeedMul?: number }>;
  /** SURVIVAL e PUZZLE com 3-5 vagas: quando sobram 2 torres, cada uma fica com pelo menos estas vidas. */
  duelLives?: Readonly<Partial<Record<'SURVIVAL' | 'PUZZLE', number>>>;
  /** Numeros de personagem trocados so na SURVIVAL desta dificuldade com 6 vagas, por cima de roster.ts. */
  survivalCharacterMods6p?: Readonly<Partial<Record<CharacterId, Readonly<Partial<Modifiers>>>>>;
  /** Episodios da serie do lobby nesta dificuldade (#100), por cima de SERIES_EPISODES. Passa de 4: repete 1, 2, 3... */
  seriesEpisodes?: number;
}

// R19 (#33): na PUZZLE (2-3 vidas) os 3 blocos perdoados do Quality Gate valiam vida extra: Aurelio 1,65x (INTERN),
// 1,90x (PLENO) e 1,97x (STAFF) a media (1920 partidas, 7 bots do servidor). Sem o gate 0,74x; com 1 bloco 1,14x
// (PLENO, 960 partidas). Ver reports/septower-r19-puzzle-roster.md.
const PUZZLE_GATE = 1;

// R20b (#33): na PUZZLE 3D o Nelcael vencia 0,09x (STAFF) e 0,04x (Sexta 18h) a media (1920 partidas). Causa: a viga.
// Sem lancar magia 0,80x/0,56x; so sem a viga 0,94x (STAFF, 120 partidas); sem CORS 0,10x (nao e a causa).
// shortcut: viga de 0 s = some no tick seguinte; trocar por outra light se o jogo pedir. Ver reports/septower-r20b-puzzle-nelcael.md.
const PUZZLE_BRIDGE_3D = 0;

// R21 (#33): na PUZZLE Sexta 18h o Emilson vencia 0,09x a media (1920 partidas). Causa: a light, que leva o bloco
// mais torto para z=0 e o endireita dentro da torre 3D. Sem magia 0,63x (480 partidas); sem o rate limit 429 e sem a
// dark: iguais a main partida a partida. Sem a light: 0,76x, pior |ln| da Sexta 2,42 -> 1,95. No STAFF tambem tirava
// o Emilson de 0,14x (0,70x), mas o Pablo caia de 0,19x para 0,12x (pior |ln| 1,97 -> 2,09): fica de fora.
// Ver reports/septower-r21-puzzle-roster.md.
// shortcut: light desligada na PUZZLE Sexta; trocar por um conserto que respeite o z se o jogo pedir.
const PUZZLE_SWARM_FIX_SEXTA = false;

// 3D: com a economia de 13 s da RACE o STAFF lancava 9 magias/jogador e perdia 38,9% dos blocos.
// 1 carga inicial + 8 pousos + recarga 10 s: 2,85 magias e perda 17,1% (STAFF ep. 1, 12 seeds).
const RACE_MAGIC_3D = { startCharges: 1, chargePerLand: 1, magicCooldownSeconds: 10 } as const;
// R13 (#33): com recarga 10 s o STAFF dava 1,88 magia/jogador no sim playtest (6 seeds); 3 s: 2,47, perda 16,3 -> 19,2%.
const RACE_MAGIC_STAFF = { startCharges: 1, chargePerLand: 1, magicCooldownSeconds: 3 } as const;

// R24 (#33): SURVIVAL Sexta 18h dava 3,15 magias/jogador (meta 2-3). Carga a cada 6 pousos (1,5), nao 4 (2).
// Ver reports/septower-r24-survival-charge.md.
const SURVIVAL_MAGIC_SEXTA = { chargePerLand: 1.5 } as const;

// R26 (#33): com 2 vidas (R25) a sessao SURVIVAL Sexta 7p ainda passava de 180 s em 10 de 80 seeds. A cauda e o
// duelo final (sobram 2 torres): mediana 8 s, ate 122 s. No duelo, no maximo 1 vida e queda 1,5x mais rapida.
// Ver reports/septower-r26-survival-sexta-7p.md.
const SURVIVAL_DUEL_7P_SEXTA = { lives: 1, fallSpeedMul: 1.5 } as const;

// R30 (#33): na SURVIVAL Sexta com 6 vagas o Pablo vencia 0,17x a media (1920 partidas, 6 bots do servidor). Causa: o
// tremor de 2 s do encaixe torto. Sem o tremor 0,74x (480); sem magia 0,12x; sem o snap inteiro 0,37x.
// Ver reports/septower-r30-survival-sexta-6p-spread.md.
// shortcut: tremor desligado so na SURVIVAL Sexta 6p; trocar por um encaixe 3D mais justo se o jogo pedir.
// R31 (#33): ali o Fernando vencia 0,19x (1920). Causa: o pulo de meio bloco ao levar magia (layoutShift).
// Sem o pulo 1,02x (480); sem toque rapido 0,23x; sem light 0,20x; sem magia 0,03x.
// Ver reports/septower-r31-survival-sexta-6p-fernando.md.
// shortcut: pulo desligado so na SURVIVAL Sexta 6p; rever se a magia dark mudar.
// R32 (#33): sem tremor o Pablo ainda vencia 0,44x ali (1920). Nao sobra deficiencia: sem snap 0,53x, sem magia 0,38x
// (480). Folga do encaixe 0,05 -> 0,1 m: 0,60x (480); atrito 1,8x deu 0,28x. Ver reports/septower-r32-survival-sexta-6p-spread.md.
// shortcut: folga maior so na SURVIVAL Sexta 6p; rever junto com o tremor.
// R34 (#33, PR #135): ali o Rafael vencia 1,83x e a Rose 1,63x a media (1920 partidas, 6 bots). Causa: a dark do
// Rafael (laco que move a peca do rival) e a light da Rose (escudo proprio) em torre 3D com 6 vagas. Sem as duas:
// Rafael 0,97x, Rose 1,43x, pior |ln| 0,682 -> 0,557 (Pablo 0,51 -> 0,57); outros modos/vagas 0/80 partidas diferentes.
// Ablacao da Rose (480): sem escudo 1,33x, sem dark 1,51x. shortcut: laco e escudo sem efeito so na SURVIVAL Sexta 6p.
const SURVIVAL_6P_SEXTA_MODS = {
  pablo: { gridSnap: { tolerance: 0.1, frictionMul: 1.4, tremorSeconds: 0, tremorImpulse: 0.3, tremorPeriodTicks: 15 } },
  fernando: { layoutShift: 0 },
  rafael: { rivalLasso: false },
  rose: { selfShield: false },
} as const;

// R35 (#100, #79): na SURVIVAL e na PUZZLE a curva estava invertida para o novato (sim-playtest 3 vagas, 24 seeds,
// 96 partidas por celula): 1a eliminacao SURVIVAL 12,6 / 12,0 / 16,1 / 16,1 s e PUZZLE 12,3 / 10,4 / 12,9 / 13,7 s
// (INTERN / PLENO / STAFF / Sexta). Com vidas iguais o 3D dura mais (~5-7 s por vida contra ~4-5 s no 2.5D).
// Vidas por dificuldade SURVIVAL 6/5/2/1, PUZZLE 5/4/2/1: 16,5 / 14,9 / 13,3 / 10,3 s e 15,3 / 13,8 / 12,9 / 10,8 s,
// mesmas seeds (--seed-base=1: 16,5 / 14,6 / 14,0 / 10,5 s e 15,9 / 13,4 / 12,6 / 10,3 s). SURVIVAL 5/4/2/1 nao ordena:
// PLENO 13,4 s, STAFF 13,3 s. Com 7 vagas a INTERN fica com 5 vidas: 6 davam perda de 26,3% com 7 bots (portao 25%,
// survival-magic.test.ts), 5 dao 22,3%. Ver reports/septower-100-79-balance.md. Ordem guardada em difficulty-order.test.ts.
// R36 (#100): com 1 vida na Sexta o Quality Gate do Aurelio (3 blocos perdoados) valia 3 vidas: Aurelio 1,98x na
// SURVIVAL Sexta 6p (120 partidas, 6 bots); com 1 bloco 1,21x. A Sexta perdoa 1 bloco nos dois modos, como as outras.
// Mesmo assim a Sexta 6p com 1 vida dava pior |ln| 0,96 (Emilson 0,38x, 480 partidas) contra 0,51 da main (3 vidas):
// com 6 vagas a Sexta tem 2 vidas e o STAFF 3 (o valor da main), ordem 6/5/3/2. Sessao Sexta 3-5 vagas: quando sobram
// 2 torres cada uma fica com pelo menos 2 vidas (duelLives); 3 vidas empatavam Sexta e STAFF com 3 vagas.
// Sexta 7p volta a 1 vida (STAFF 2 > Sexta 1: 14,6 contra 9,9 s, 21/24 seeds; sessao 57-157 s, 0/24 acima de 180 s).
// R37 (#79, #100): na RACE a curva estava fora de ordem para o novato (sim-playtest 3 vagas, 24 seeds x ep. 1-4,
// 96 partidas por celula): perda 24,8 / 35,7 / 20,4 / 36,8% (INTERN / PLENO / STAFF / Sexta), STAFF > PLENO em 6/24
// seeds; #79 (INTERN <= 25% em >= 80% de 108 partidas, 3/5/7 vagas) 59/108. Meta INTERN 7 m e PLENO 9 m, queda da
// RACE STAFF 1,6 e Sexta 1,56: 11,6 / 22,6 / 31,2 / 42,3% (--seed-base=1: 14,9 / 21,5 / 34,4 / 40,7%), pares >= 16/24
// seeds nas duas bases; #79 98/108 e 91/108. Queda INTERN mais lenta nao ajuda (0,6: 60/108): o erro do novato cai em
// qualquer velocidade, torre mais baixa cai menos. Custo: sessao INTERN 30-89 s (main 48-150) e magia INTERN 1,5/jogador
// (main 2,4). Ver reports/septower-race-r6.md. Ordem e portao guardados em race-order.test.ts.
// R38 (#79, #100, #33): a queda da RACE virou campo da dificuldade (raceFallSpeedMul, lido por sim.ts so na RACE), sem
// excecao por personagem no card. Magia da RACE INTERN 4/8 por pouso (3 e 3,5 dao 1,88 magias por jogador em
// race-magic.test, 4 da 2,19). Com 4 o Aurelio ficava em 0,47 / 0,60 / 0,39 / 0,31 / 0,40x a media (winrate.test,
// 240 partidas, bases 5000-9000) e o Fernando, que pula ao levar magia, em 0,40x na base do teste. So na RACE INTERN:
// Aurelio sem o +0,25 s na chegada e Fernando sem o pulo: 0,99 / 0,89 / 0,88 / 0,89x e 0,75 / 0,67 / 0,90 / 0,44x
// (bases 5000-8000). Sim-playtest com os valores deste commit: perda novato 11,6 / 22,6 / 32,8 / 42,3% (b1 13,1 / 21,5 /
// 33,1 / 40,7%), pares >= 16/24 seeds; #79 97/108 e 95/108. Ver reports/septower-race-r6.md.
const RACE_GOAL_INTERN = 7;
const RACE_GOAL_PLENO = 9;
const RACE_FALL_STAFF = 1.6;
const RACE_FALL_SEXTA = 1.56;
const RACE_MAGIC_INTERN = { startCharges: 1, chargePerLand: 4, magicCooldownSeconds: 1 } as const;
const RACE_INTERN_MODS = { aurelio: { finishHoldExtraSeconds: 0 }, fernando: { layoutShift: 0 } } as const;
// #100: com 4 episodios a serie RACE INTERN (partidas + 3 intervalos de 8 s) dava 54-60 s com 7 vagas (sim-playtest,
// 24 seeds em 2 bases). 5: 68-107 s em toda celula INTERN, nenhum episodio cortado no teto de 180 s; 6 ja cortava.
// A partida nao muda (mesmas seeds nos ep. 1-4); so entra o ep. 5. Ver reports/septower-100-sessions.md.
const SERIES_EPISODES_INTERN = 5;

export const DIFFICULTIES: Readonly<Record<DifficultyId, Difficulty>> = {
  // R8 (#33): PUZZLE INTERN com 2 vidas dava sessao (ep. 1-4) de 39-62 s, 1 de 9 na faixa 60-180 s.
  // 3 vidas: 7 de 9 (50-80 s), perda PUZZLE 16,2% -> 21,2% (reports/septower-r8-pacing.md).
  INTERN: { id: 'INTERN', lockZ: true, rotationAxes: ['z'], fallSpeedMul: 0.8, windMul: 0.5, raceMagic: RACE_MAGIC_INTERN, raceGoalHeight: RACE_GOAL_INTERN, raceCharacterMods: RACE_INTERN_MODS, modeLives: { SURVIVAL: 6, PUZZLE: 5 }, survivalLives7p: 5, puzzleQualityGateBlocks: PUZZLE_GATE,
    seriesEpisodes: SERIES_EPISODES_INTERN },
  // R15 (#33): PUZZLE PLENO com 4 pousos por carga dava 1,74 magia/jogador (sim, ep. 1-4, seeds 1-6); 3 pousos: 2,02,
  // e 1,91 nas seeds 7-12. 2 pousos: 2,36 (2,37 nas seeds 7-12), perda 16,7 -> 16,8% (reports/septower-r15-puzzle-magic.md).
  PLENO: { id: 'PLENO', lockZ: true, rotationAxes: ['z'], fallSpeedMul: 1, windMul: 0.67, raceGoalHeight: RACE_GOAL_PLENO, modeLives: { SURVIVAL: 5, PUZZLE: 4 }, puzzleMagic: { chargePerLand: 4 }, puzzleQualityGateBlocks: PUZZLE_GATE },
  // R7 (#33): com 12 m a sessao RACE STAFF (ep. 1-4) dava 185-331 s, acima dos 60-180 s, e 1 rodada no teto de 180 s.
  // 9 m: 3 de 3 sessoes na faixa (144-168 s), perda 47,7% -> 38,6% (reports/septower-r7-pacing.md).
  // R14 (#33): com a recarga de 3 s (R13) a sessao RACE STAFF 3p s2 (ep. 1-4) dava 203 s. 8 m: 6/6 na faixa (109-141 s),
  // 8 seeds novas: 0/24 fora (9 m: 3/24), magia 2,10-2,42/jogador, perda 17,8% -> 15,5% (reports/septower-r14-race-tuning.md).
  // R18 (#33): Nelcael 1,61x na RACE STAFF (1920 partidas). Causa: a MEGA6 a cada 12 pecas soma altura rapido
  // na meta de 8 m; sem ela 0,95x. Aqui a MEGA6 dele vem a cada 18 pecas (0,98x): ver reports/septower-r18-3d-roster.md.
  STAFF: {
    id: 'STAFF', lockZ: false, rotationAxes: ['x', 'y', 'z'], fallSpeedMul: 1.1, windMul: 1.5, raceMagic: RACE_MAGIC_STAFF, raceGoalHeight: 8, modeLives: { SURVIVAL: 2 }, survivalLives6p: 3,
    raceFallSpeedMul: RACE_FALL_STAFF, raceCharacterMods: { nelcael: { megaPieceEvery: 18 } }, puzzleQualityGateBlocks: PUZZLE_GATE, puzzleBridgeSeconds: PUZZLE_BRIDGE_3D,
  },
  // R13 (#33): com 12 m as torres da Sexta subiam a 9-11 m e desabavam (sim, 3/5/7p, ep. 1-4, seeds 1-6): perda 28,8%,
  // 1/72 no teto de 180 s. 10 m: 72/72 fecham, perda 21,8%, magia 2,14/jogador. 9 m dava magia 1,89 (< 2).
  // R17 (#33): Rose 0,42x na RACE Sexta (1920 partidas). Causa: hard drop 30% mais lento; sem ele 1,39x.
  // Aqui o hard drop fica 15% mais lento: ver reports/septower-r17-rose-race-sexta.md.
  FRIDAY_18H: {
    id: 'FRIDAY_18H', lockZ: false, rotationAxes: ['x', 'y', 'z'], fallSpeedMul: 1.3, windMul: 1.25, raceMagic: RACE_MAGIC_3D, raceGoalHeight: 10, modeLives: { SURVIVAL: 1, PUZZLE: 1 },
    raceFallSpeedMul: RACE_FALL_SEXTA, raceCharacterMods: { rose: { hardDropMul: 0.85 } }, puzzleBridgeSeconds: PUZZLE_BRIDGE_3D, puzzleSwarmFix: PUZZLE_SWARM_FIX_SEXTA,
    puzzleQualityGateBlocks: PUZZLE_GATE, survivalQualityGateBlocks: PUZZLE_GATE, duelLives: { SURVIVAL: 2, PUZZLE: 2 },
    // R22 (#33): na SURVIVAL Sexta o Emilson vencia 0,09x e o Nelcael 0,02x a media (1920 partidas). Causa: a light
    // do Emilson e a viga do Nelcael, como na PUZZLE 3D. Sem elas 0,72x / 0,73x (480); com as duas: 0,67x / 0,62x,
    // pior |ln| 3,70 -> 2,09 (1920). Ver reports/septower-r22-survival-emilson.md.
    // shortcut: light e viga sem efeito na SURVIVAL Sexta; trocar por versoes que respeitem a torre 3D se o jogo pedir.
    survivalSwarmFix: false, survivalBridgeSeconds: 0, survivalMagic: SURVIVAL_MAGIC_SEXTA,
    // R25 (#33): na SURVIVAL Sexta com 7 vagas a sessao (ep. 1-4) passava de 180 s em 12 de 44 seeds (ate 232 s);
    // 3 e 5 vagas: 0 de 44. Rodada 7p mais longa (mediana 30-42 s, cauda 129 s). 2 vidas so com 7 vagas: 5 de 44,
    // magia 7p 2,85 -> 2,46, pior |ln| 2,09 -> 1,91 (1920). Ver reports/septower-r25-survival-sexta-length.md.
    survivalDuel7p: SURVIVAL_DUEL_7P_SEXTA,
    survivalCharacterMods6p: SURVIVAL_6P_SEXTA_MODS,
    survivalLives6p: 2,
  },
};

export interface Episode {
  id: EpisodeId;
  names: Readonly<Record<ThemeId, string>>;
  /** Forca lateral base (N por cubo exposto) ao longo de +x. */
  windForcePerCell: number;
  /** Multiplicador de atrito de todos os blocos pousados. */
  frictionMul: number;
}

export const EPISODES: Readonly<Record<EpisodeId, Episode>> = {
  1: { id: 1, names: { arcane: 'Vale dos Ventos', vek: 'Automacao Raiz Vector' }, windForcePerCell: 1.5, frictionMul: 1 },
  2: { id: 2, names: { arcane: 'Caldeira Vulcanica', vek: 'Guerra a Planilha Paralela' }, windForcePerCell: 0, frictionMul: 1 },
  3: { id: 3, names: { arcane: 'Cidadela Glacial', vek: 'Caos Operacional (Piso Molhado)' }, windForcePerCell: 0, frictionMul: 0.2 },
  4: { id: 4, names: { arcane: 'Vortice Astral', vek: 'Tempestade de Webhooks' }, windForcePerCell: 0.5, frictionMul: 1 },
};

/** #100: episodios da serie do lobby quando a dificuldade nao troca (os 4 mapas, uma vez cada). */
export const SERIES_EPISODES = 4;

/**
 * Lista de episodios da serie desta dificuldade: 1, 2, 3, 4 e, passando de 4, de novo 1, 2... A serie ainda para
 * antes do teto de 180 s da sala (apps/server/src/room.ts SERIES_MAX_SECONDS).
 */
export function seriesEpisodes(difficulty: DifficultyId): EpisodeId[] {
  const ids = Object.values(EPISODES).map((e) => e.id);
  const n = DIFFICULTIES[difficulty].seriesEpisodes ?? SERIES_EPISODES;
  return Array.from({ length: n }, (_, i) => ids[i % ids.length]!);
}

/** Economia de magia (docs/0002 secao 3). */
export const MAGIC = {
  /** Pousos (sem os que caem no abismo) para ganhar 1 carga. */
  piecesPerCharge: 8,
  maxCharges: 1,
  /** Depois do uso, pousos nao contam por este tempo. */
  cooldownSeconds: 20,
} as const;

export interface ModeRules {
  id: ModeId;
  goalHeight: number;
  finishHoldSeconds: number;
  lives: number;
  /** Cargas de magia no inicio da partida (0..MAGIC.maxCharges). */
  startCharges: number;
  /** Quanto cada pouso soma ao progresso da carga (carga cheia = MAGIC.piecesPerCharge). */
  chargePerLand: number;
  /** Recarga depois do uso, em s; pousos nao contam neste tempo. */
  magicCooldownSeconds: number;
  /** Fim forcado da partida, em s: vence a torre mais alta. Infinity = sem limite. */
  timeLimitSeconds: number;
}

export const MODES: Readonly<Record<ModeId, ModeRules>> = {
  // RACE dura ~13 s: com 20 s de recarga cada jogador lancava ~1 magia (auditoria r4).
  // Vidas infinitas: sem limite a RACE de quem nao chega nunca acaba (auditoria 2 Q1: 0 de 48 em 120 s).
  // R13 (#33): 4 pousos por carga davam 1,98 (INTERN) e 1,87 (PLENO) magia/jogador no sim playtest; 3 pousos: 2,27 e 2,30.
  RACE: { id: 'RACE', goalHeight: 12, finishHoldSeconds: 3, lives: Infinity, startCharges: 1, chargePerLand: 3, magicCooldownSeconds: 1, timeLimitSeconds: 180 },
  // SURVIVAL dura ~10-25 s por rodada: com a economia base eram 0,33-1 magia/jogador e ate 67% sem magia (r8).
  SURVIVAL: { id: 'SURVIVAL', goalHeight: Infinity, finishHoldSeconds: 0, lives: 3, startCharges: 1, chargePerLand: 2, magicCooldownSeconds: 1, timeLimitSeconds: Infinity },
  // R7 (#33): com 1 vida a rodada acabava em ~6-10 s e a sessao (ep. 1-4) em 30-55 s, 2 de 9 na faixa 60-180 s.
  // 2 vidas: 11 de 27 sessoes na faixa (3 seeds), perda 8,6% -> 14,5%; 3 vidas deu 10 de 27 e STAFF 7p > 180 s.
  // R10 (#33): com a economia base (0 carga, 8 pousos, recarga 20 s) a rodada de ~15 s dava 0,44-0,62 magia/jogador
  // e 39-56% sem magia. So carga inicial ou so 4 pousos: ~1; e 4 pousos + recarga 5 s: 1,47. A economia da RACE e da
  // SURVIVAL (1 carga, 4 pousos, 1 s): 1,80-2,69, perda igual (reports/septower-r10-rules.md, 6 seeds).
  PUZZLE: { id: 'PUZZLE', goalHeight: Infinity, finishHoldSeconds: 0, lives: 2, startCharges: 1, chargePerLand: 2, magicCooldownSeconds: 1, timeLimitSeconds: Infinity },
};

/** Regras da partida: o modo mais o que a dificuldade troca na RACE. SSOT para sim, arena e playtests. */
export function matchRules(mode: ModeId, difficulty: DifficultyId, seats?: number): ModeRules {
  const d = DIFFICULTIES[difficulty];
  if (mode !== 'RACE') {
    const seatLives = mode !== 'SURVIVAL' ? undefined : seats === 7 ? d.survivalLives7p : seats === 6 ? d.survivalLives6p : undefined;
    const lives = seatLives ?? d.modeLives?.[mode];
    const magic = mode === 'PUZZLE' ? d.puzzleMagic : d.survivalMagic;
    if (lives === undefined && magic === undefined) return MODES[mode];
    return { ...MODES[mode], ...magic, ...(lives === undefined ? {} : { lives }) };
  }
  return { ...MODES.RACE, ...d.raceMagic, ...(d.raceGoalHeight === undefined ? {} : { goalHeight: d.raceGoalHeight }) };
}
