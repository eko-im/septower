// PR #49: pedestais a VIEW_SEAT_SPACING (9.5 m) so na tela. Guarda: a torre mais larga que o sim deixa
// ficar de pe (vento mais forte, 3D, pecas empurradas ate a borda) nao invade a vizinha, e boneco e raio
// de magia ficam presos a vaga certa.
import { beforeAll, describe, expect, it } from 'vitest';
import { MeshBuilder, NullEngine, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import { DIFFICULTIES, EPISODES, Match, initPhysics, PHYSICS } from '@septower/shared';
import { STAND } from '@septower/avatars/crew';
import { VIEW_SEAT_SPACING, arcLayout, type SeatPlace } from '../src/layout.js';
import { Arena } from '../src/scene.js';

beforeAll(async () => { await initPhysics(); });

type P2 = { x: number; z: number };
/** Fecho convexo (cadeia monotona). */
function hull(ps: P2[]): P2[] {
  const p = [...ps].sort((a, b) => a.x - b.x || a.z - b.z);
  const cr = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const half = (list: P2[]) => { const h: P2[] = []; for (const q of list) { while (h.length >= 2 && cr(h[h.length - 2]!, h[h.length - 1]!, q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half([...p].reverse())];
}

/**
 * Pior caso tirado das regras, nao de um nome fixo: a dificuldade de maior windMul (empate: a 3D, que
 * anda em z tambem) e o episodio de maior vento. Se as regras mudarem, o teste segue no pior caso.
 */
const WORST_DIFFICULTY = Object.values(DIFFICULTIES).reduce((a, b) =>
  b.windMul > a.windMul || (b.windMul === a.windMul && !b.lockZ && a.lockZ) ? b : a);
const WORST_EPISODE = Object.values(EPISODES).reduce((a, b) => (b.windForcePerCell > a.windForcePerCell ? b : a));

/**
 * Maior |x| e |z| locais (centro de celula + CUBE_REACH) de um bloco pousado acima do topo do pedestal.
 * Na dificuldade e no episodio de WORST_DIFFICULTY / WORST_EPISODE (vento mais forte).
 * So conta bloco parado (|v| <= 0.05 m/s) por 1 s seguido, ou seja, a torre.
 * Cada peca anda k celulas para a direita ou esquerda (k = 0..6) e cai com hard drop.
 */
function measuredFootprint(): P2[] {
  const pts: P2[] = [];
  let piece = 0;
  // RACE: vidas infinitas, a peca perdida nao encerra. 3 sementes, 90 s cada (ou ate a vaga terminar).
  for (const seed of [7, 8, 9]) {
    const m = new Match({ seed, seats: [{ character: null }], mode: 'RACE', difficulty: WORST_DIFFICULTY.id, episode: WORST_EPISODE.id, theme: 'datacenter' });
    const s = m.seats[0]!;
    let moves = 0, seen = 0;
    const still = new Map<number, number>();
    for (let t = 0; t < PHYSICS.tickHz * 90 && !s.finished; t++) {
      const done = s.landed.length + s.lostBlocks;
      if (done !== seen) { seen = done; piece++; moves = 0; }
      const k = piece % 7, dir = piece % 2 ? 1 : -1;
      if (t % 10 === 0) {
        if (moves < k) { m.push(0, { t: 'move', dx: dir, dz: piece % 3 === 0 ? dir : 0 }); moves++; }
        else m.push(0, { t: 'hard' });
      }
      m.step();
      for (const b of s.landed) {
        // Torre = bloco parado. Bloco que escorrega do topo e cai no vento e transitorio (some no killPlane).
        // Parado ha 1 s: um bloco que tomba para por 1 a 5 ticks na borda antes de cair (medido).
        const v = b.linvel(), n = Math.hypot(v.x, v.y, v.z) <= 0.05 ? (still.get(b.handle) ?? 0) + 1 : 0;
        still.set(b.handle, n);
        if (n < PHYSICS.tickHz) continue;
        for (const c of m.cellCenters(b)) {
          if (c.y <= 0) continue; // ja abaixo do topo do pedestal: caindo no abismo, some no killPlane
          const x = c.x - s.originX;
          for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] as const) pts.push({ x: x + dx, z: c.z + dz });
        }
      }
    }
    m.free();
  }
  expect(piece, 'pecas jogadas').toBeGreaterThan(40);
  // O pior caso tem que ser 3D: a pegada em z e parte da guarda.
  expect(WORST_DIFFICULTY.lockZ, `${WORST_DIFFICULTY.id} e 2.5D`).toBe(false);
  return hull(pts);
}

/** Ponto local da vaga -> mundo da arena (mesma conta de instances.ts, scene.ts e crew.ts). */
const world = (p: SeatPlace, x: number, z: number): P2 => {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return { x: p.x + x * c + z * s, z: p.z - x * s + z * c };
};
/** Poligono local da vaga, no mundo. */
const place = (p: SeatPlace, poly: P2[]): P2[] => poly.map((v) => world(p, v.x, v.z));
/** Retangulo local [-hx, hx] x [-hz, hz] da vaga, no mundo. */
const rect = (p: SeatPlace, hx: number, hz: number): P2[] => [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => world(p, x!, z!));
/** Folga entre 2 poligonos convexos pelo eixo separador (> 0 = nao se tocam). */
function gap(a: P2[], b: P2[]): number {
  let best = -Infinity;
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
      const nx = q.z - p.z, nz = p.x - q.x, l = Math.hypot(nx, nz);
      const pa = a.map((v) => (v.x * nx + v.z * nz) / l), pb = b.map((v) => (v.x * nx + v.z * nz) / l);
      best = Math.max(best, Math.min(...pb) - Math.max(...pa), Math.min(...pa) - Math.max(...pb));
    }
  }
  return best;
}

describe(`vagas a ${VIEW_SEAT_SPACING} m na tela`, () => {
  it('a torre mais larga medida no sim (vento maximo, 3D, pecas na borda) nao encosta na vizinha', () => {
    // Pegada de toda celula parada medida, espelhada nos dois lados (a vizinha pode inclinar para ca),
    // mais o piso teorico: peca I (4 m) em balanco com o centro de massa na borda do pedestal.
    const m = measuredFootprint();
    const span = Math.max(...m.map((v) => Math.abs(v.x)), PHYSICS.pedestalHalfWidth + 2);
    const foot = hull([...m, ...m.map((v) => ({ x: -v.x, z: v.z })), { x: span, z: 0 }, { x: -span, z: 0 }]);
    const fz = Math.max(...foot.map((v) => Math.abs(v.z)));
    for (let n = 2; n <= 7; n++) {
      const p = arcLayout(n);
      for (let i = 1; i < n; i++) {
        const g = gap(place(p[i - 1]!, foot), place(p[i]!, foot));
        expect(g, `${n} vagas, ${i - 1}|${i}, pegada ${span.toFixed(2)} x ${fz.toFixed(2)} m`).toBeGreaterThan(0);
      }
    }
  }, 60_000);

  it('o boneco de cada vaga fica fora da torre vizinha e mais perto da propria vaga', () => {
    const p = arcLayout(7);
    const hx = PHYSICS.pedestalHalfWidth + 1, hz = PHYSICS.pedestalHalfDepth3D + 1;
    p.forEach((place, i) => {
      const a = world(place, STAND.x, STAND.z);
      const near = p.map((q) => Math.hypot(q.x - a.x, q.z - a.z));
      expect(near.indexOf(Math.min(...near)), `boneco ${i}`).toBe(i);
      // Boneco ~1 m de raio (escala 2.1): o centro fica a mais de 1 m da pegada da vizinha.
      for (const j of [i - 1, i + 1]) {
        if (!p[j]) continue;
        // Ponto no referencial da vizinha: distancia ate o retangulo [-hx, hx] x [-hz, hz].
        const q = p[j]!, dx = a.x - q.x, dz = a.z - q.z, c = Math.cos(q.yaw), sn = Math.sin(q.yaw);
        const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
        expect(Math.hypot(Math.max(0, Math.abs(lx) - hx), Math.max(0, Math.abs(lz) - hz)), `boneco ${i} x torre ${j}`).toBeGreaterThan(1);
      }
    });
  });

  it('o raio de magia sai da vaga que lanca e chega na vaga alvo', () => {
    // Arena inteira pede canvas; o raio so usa places, heightOf, local e o pool de malhas.
    const engine = new NullEngine(), scene = new Scene(engine);
    const beams = [0, 1, 2].map((i) => {
      const mesh = MeshBuilder.CreateCylinder(`b${i}`, { height: 1 }, scene);
      mesh.material = new StandardMaterial(`m${i}`, scene);
      mesh.isVisible = false;
      return { mesh, until: 0 };
    });
    const proto = Arena.prototype as unknown as Record<string, unknown>;
    const fake = { places: arcLayout(7), beams, beamMs: 1e9, heightOf: () => 3, local: proto.local };
    for (const [from, to] of [[0, 6], [2, 3], [5, 1]] as const) {
      Arena.prototype.castBeam.call(fake as unknown as Arena, from, to, '#ffffff', 1e9);
      const mesh = beams.find((b) => b.mesh.isVisible)!.mesh;
      const a = fake.places[from]!, b = fake.places[to]!;
      // Meio entre o topo das 2 vagas e comprimento = distancia entre elas (lancador +2 m, alvo +1 m).
      expect(mesh.position.x).toBeCloseTo((a.x + b.x) / 2, 5);
      expect(mesh.position.z).toBeCloseTo((a.z + b.z) / 2, 5);
      expect(mesh.scaling.y).toBeCloseTo(Math.hypot(a.x - b.x, 1, a.z - b.z), 5);
      for (const x of beams) x.mesh.isVisible = false;
    }
    engine.dispose();
  });
});
