/** SSOT de temas, dificuldades, episodios e modos. */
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
  windMul: number;
}

export const DIFFICULTIES: Readonly<Record<DifficultyId, Difficulty>> = {
  INTERN: { id: 'INTERN', lockZ: true, rotationAxes: ['z'], fallSpeedMul: 0.8, windMul: 0.5 },
  PLENO: { id: 'PLENO', lockZ: true, rotationAxes: ['z'], fallSpeedMul: 1, windMul: 0.67 },
  STAFF: { id: 'STAFF', lockZ: false, rotationAxes: ['x', 'y', 'z'], fallSpeedMul: 1.1, windMul: 1.5 },
  FRIDAY_18H: { id: 'FRIDAY_18H', lockZ: false, rotationAxes: ['x', 'y', 'z'], fallSpeedMul: 1.3, windMul: 2 },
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

export interface ModeRules {
  id: ModeId;
  goalHeight: number;
  finishHoldSeconds: number;
  lives: number;
}

export const MODES: Readonly<Record<ModeId, ModeRules>> = {
  RACE: { id: 'RACE', goalHeight: 12, finishHoldSeconds: 3, lives: Infinity },
  SURVIVAL: { id: 'SURVIVAL', goalHeight: Infinity, finishHoldSeconds: 0, lives: 3 },
  PUZZLE: { id: 'PUZZLE', goalHeight: Infinity, finishHoldSeconds: 0, lives: 1 },
};

/** Economia de magia (docs/0002 secao 3). */
export const MAGIC = {
  /** Pousos (sem os que caem no abismo) para ganhar 1 carga. */
  piecesPerCharge: 8,
  maxCharges: 1,
  /** Depois do uso, pousos nao contam por este tempo. */
  cooldownSeconds: 20,
} as const;
