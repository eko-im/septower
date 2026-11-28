// Animacao do boneco como funcao pura do tempo (sem Babylon): parado, comemorando ou levando magia.
// O boneco olha para +z; y para cima; bracos giram no ombro em torno de z (pra cima = para fora).

export interface Pose {
  /** Pulo / respiracao (m). */
  y: number;
  /** Balanco lateral do corpo (m). */
  x: number;
  /** Inclinacao do corpo para tras (rad, negativo = para longe da camera). */
  lean: number;
  /** Giro da cabeca (rad em torno de x, negativo = olha para cima). */
  headTilt: number;
  /** Bracos: giro no ombro (rad em torno de z). 0 = caido; ~2,6 = para cima. */
  armL: number;
  armR: number;
  /** Giro da orbita (drones, aura), rad. */
  orbit: number;
  /** Mistura de vermelho do susto (0..1). */
  hurt: number;
}

export type Mood = 'idle' | 'cheer' | 'flinch';

/** Quanto dura o susto de uma magia recebida (s). */
export const FLINCH_SECONDS = 0.7;
/** Pico do susto (s): pose usada na cena congelada. */
export const FLINCH_PEAK = 0.12;
/** Instante fixo da comemoracao na cena congelada (s): bracos no alto, no ar. */
export const CHEER_STILL = 0.3;

/** Envelope do susto: sobe rapido ate o pico e volta. */
function flinchEnv(age: number): number {
  if (age < 0 || age >= FLINCH_SECONDS) return 0;
  return age < FLINCH_PEAK ? age / FLINCH_PEAK : 1 - (age - FLINCH_PEAK) / (FLINCH_SECONDS - FLINCH_PEAK);
}

/**
 * t = relogio do boneco (s); phase = defasagem por vaga (para os 7 nao respirarem juntos);
 * flinchAge = s desde a ultima magia recebida (null = nenhuma); cheering = a vaga venceu.
 */
export function poseAt(t: number, phase: number, flinchAge: number | null, cheering: boolean): Pose {
  const w = 2 * Math.PI;
  const breathe = Math.sin((w * t) / 1.8 + phase);
  const p: Pose = {
    y: 0.04 * (breathe + 1), x: 0, lean: 0, headTilt: 0.05 * Math.sin((w * t) / 3.1 + phase),
    armL: -0.12 - 0.05 * breathe, armR: 0.12 + 0.05 * breathe, orbit: t * 1.3 + phase, hurt: 0,
  };
  if (cheering) {
    const hop = Math.abs(Math.sin((Math.PI * t) / 0.6));
    p.y = 0.55 * hop;
    p.armL = -2.5 - 0.3 * Math.sin(w * t * 1.7);
    p.armR = 2.5 + 0.3 * Math.sin(w * t * 1.7 + 1);
    p.headTilt = -0.25;
    p.orbit = t * 4 + phase;
  }
  const f = flinchAge === null ? 0 : flinchEnv(flinchAge);
  if (f > 0) {
    p.lean = -0.38 * f;
    p.x = 0.08 * f * Math.sin((flinchAge ?? 0) * 60);
    p.headTilt += 0.3 * f;
    // Bracos na frente do rosto (defesa).
    p.armL = p.armL + (-1.6 - p.armL) * f;
    p.armR = p.armR + (1.6 - p.armR) * f;
    p.hurt = f;
  }
  return p;
}

/** Humor que a pose mostra (teste e ?debug). */
export function moodOf(flinchAge: number | null, cheering: boolean): Mood {
  if (flinchAge !== null && flinchEnv(flinchAge) > 0) return 'flinch';
  return cheering ? 'cheer' : 'idle';
}
