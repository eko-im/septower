// Logica pura de layout (sem Babylon): arco dos pedestais e enquadramento da camera.
import { PHYSICS } from './shared.js';

/** Giro entre pedestais vizinhos no arco (doc 0001:21). 7 vagas = 90 graus no total. */
export const ARC_STEP_DEG = 15;

/**
 * Distancia entre pedestais vizinhos NA TELA (m). So visual: cada torre e desenhada no proprio referencial
 * da vaga, e o sim segue com PHYSICS.seatSpacing (14 m). Com 7 vagas a camera e limitada pela largura do
 * arco; 14 m dava cubo de 17 px em 1080p. 9.5 m da >= 24 px (legivel do sofa a 3 m) e deixa 5.5 m
 * entre as bordas dos pedestais. Medido no navegador e coberto em arena.test.ts.
 */
export const VIEW_SEAT_SPACING = 9.5;

export interface SeatPlace {
  x: number;
  z: number;
  /** Giro em torno de y (rad). A frente da vaga olha para o centro do arco. */
  yaw: number;
}

/**
 * Vagas num arco de circulo com corda = VIEW_SEAT_SPACING entre vizinhos.
 * O centro do arco fica em +z (lado da camera); a vaga do meio fica em x = 0, z = 0.
 */
export function arcLayout(n: number, spacing: number = VIEW_SEAT_SPACING, stepDeg: number = ARC_STEP_DEG): SeatPlace[] {
  if (n <= 0) return [];
  const step = (stepDeg * Math.PI) / 180;
  const r = spacing / (2 * Math.sin(step / 2));
  const mid = (n - 1) / 2;
  const out: SeatPlace[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i - mid) * step;
    // Sentido do sim: indice maior = mais para +x.
    out.push({ x: r * Math.sin(a), z: r - r * Math.cos(a), yaw: -a });
  }
  return out;
}

/** Lobby: margem a direita (m) para o boneco da ultima vaga e fracao da tela que o chao desce. */
export interface StageFrame {
  right: number;
  lift: number;
}

export interface CameraFrame {
  pos: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

/**
 * Camera que ve todas as vagas e a torre mais alta. Sobe com a torre.
 * fovY em rad, aspect = largura / altura.
 */
export function frameCamera(places: readonly SeatPlace[], tallest: number, goal: number | null, fovY: number, aspect: number, stage: StageFrame | null = null): CameraFrame {
  const half = PHYSICS.pedestalHalfWidth + 1.5;
  let minX = -half, maxX = half, maxZ = 0;
  for (const p of places) {
    minX = Math.min(minX, p.x - half);
    maxX = Math.max(maxX, p.x + half + (stage?.right ?? 0));
    maxZ = Math.max(maxZ, p.z);
  }
  // Mostra a peca que nasce (sim.ts: altura + spawnClearance, celulas ate ~2 m acima) e, se perto, a meta.
  const top = Math.max(6, tallest + PHYSICS.spawnClearance + 2, goal !== null && goal - tallest < 6 ? goal + 2 : 0);
  const bottom = -1;
  const width = maxX - minX;
  const height = top - bottom;
  const tanY = Math.tan(fovY / 2);
  const distW = width / 2 / (tanY * aspect);
  const distH = height / 2 / tanY;
  const dist = Math.max(distW, distH) * 1.05;
  const cx = (minX + maxX) / 2;
  // Palco do lobby: sobe a camera `lift` da altura da tela, e o chao desce para a faixa de baixo.
  const cy = (top + bottom) / 2 + (stage ? stage.lift * 2 * dist * tanY : 0);
  // Camera atras da corda (lado +z), um pouco acima, olhando para o meio do arco.
  return {
    pos: { x: cx, y: cy + dist * 0.18, z: maxZ + dist },
    target: { x: cx, y: cy, z: maxZ * 0.5 },
  };
}
