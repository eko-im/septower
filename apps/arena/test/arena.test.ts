// Logica pura da arena: arco, camera, interpolacao, snapshot -> instancias, efeitos e eventos.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EFFECT_IDS, type BodySnapshot, type GameEvent, type MatchSnapshot } from '@septower/shared/view';
import { ARC_STEP_DEG, VIEW_SEAT_SPACING, arcLayout, frameCamera, type CameraFrame } from '../src/layout.js';
import { SnapshotBuffer, nlerpQuat, tickAlpha } from '../src/interp.js';
import { GROUP_OF, InstanceBatch, KIND_COLOR, STRESS_COLOR, collectStress, collectTints, fillInstances, indexBodies, isJump } from '../src/instances.js';
import { CHARACTER_COLOR, effectVisual } from '../src/look.js';
import { HudFeedback, react, wonNow, type JuiceSink } from '../src/juice.js';
import { cueEvents, FIXTURE, shapesOf, towerize } from '../src/demo.js';
import { PHYSICS, PIECE_CELLS } from '../src/shared.js';

const close = (a: number, b: number, eps = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(eps);
const batches = (): [InstanceBatch, InstanceBatch, InstanceBatch] => [new InstanceBatch(4), new InstanceBatch(4), new InstanceBatch(4)];
const clone = (s: MatchSnapshot): MatchSnapshot => JSON.parse(JSON.stringify(s)) as MatchSnapshot;

function fill(next: MatchSnapshot, prev: MatchSnapshot | null = null, alpha = 1, prev2: MatchSnapshot | null = null) {
  const b = batches();
  const n = fillInstances({
    next, alpha, prevById: indexBodies(prev, new Map()), prev2ById: indexBodies(prev2, new Map()),
    places: arcLayout(next.seats.length), shapes: new Map(shapesOf(FIXTURE).map((s) => [s.id, s])),
    stress: collectStress(next, new Set()), tints: collectTints(next, []), boost: [1, 1, 1],
  }, b);
  return { n, b };
}

/** Matriz da instancia do 1o cubo do corpo `id` (os corpos sao escritos na ordem do snapshot). */
function firstCubeOf(snap: MatchSnapshot, id: number, b: [InstanceBatch, InstanceBatch, InstanceBatch]): Float32Array {
  const seen = [0, 0, 0];
  for (const seat of snap.seats) for (const body of seat.bodies) {
    const g = GROUP_OF[body.kind];
    if (body.id === id) return b[g].matrices.subarray(seen[g]! * 16, seen[g]! * 16 + 16);
    seen[g]! += PIECE_CELLS[body.kind].length;
  }
  throw new Error(`corpo ${id} fora do snapshot`);
}

describe('arco dos pedestais', () => {
  it('7 vagas: centro em x=0, vizinhos a VIEW_SEAT_SPACING, giro de 15 graus entre vizinhos, simetrico', () => {
    const p = arcLayout(7);
    expect(p).toHaveLength(7);
    close(p[3]!.x, 0);
    close(p[3]!.z, 0);
    for (let i = 1; i < 7; i++) {
      close(Math.hypot(p[i]!.x - p[i - 1]!.x, p[i]!.z - p[i - 1]!.z), VIEW_SEAT_SPACING);
      close(p[i - 1]!.yaw - p[i]!.yaw, (ARC_STEP_DEG * Math.PI) / 180);
      close(p[i]!.x, -p[6 - i]!.x);
    }
    expect(p[0]!.x).toBeLessThan(p[6]!.x);
  });

  it('camera ve todas as vagas em 16:9 e sobe com a torre mais alta', () => {
    const p = arcLayout(7);
    const fov = 0.62, aspect = 16 / 9;
    const low = frameCamera(p, 2, 12, fov, aspect);
    const high = frameCamera(p, 30, 12, fov, aspect);
    expect(high.target.y).toBeGreaterThan(low.target.y);
    const tanX = Math.tan(fov / 2) * aspect;
    for (const s of p) {
      for (const dx of [-PHYSICS.pedestalHalfWidth, PHYSICS.pedestalHalfWidth]) {
        const depth = low.pos.z - s.z;
        expect(Math.abs(s.x + dx - low.pos.x) / depth).toBeLessThan(tanX);
      }
    }
  });

  it('camera ve a peca que acabou de nascer (torre + spawnClearance) com 1 a 7 vagas', () => {
    const fov = 0.62, aspect = 16 / 9;
    for (let n = 1; n <= 7; n++) {
      for (const tallest of [0, 2, 12]) {
        const f = frameCamera(arcLayout(n), tallest, null, fov, aspect);
        // Borda de cima da tela no plano z = 0 (as vagas ficam em z >= 0, mais perto da camera).
        const pitch = Math.atan2(f.pos.y - f.target.y, f.pos.z - f.target.z);
        const upper = f.pos.y - Math.tan(pitch - fov / 2) * f.pos.z;
        // Corpo ativo nasce em altura + spawnClearance; as celulas sobem ate +1.5 m do centro.
        expect(upper).toBeGreaterThan(tallest + PHYSICS.spawnClearance + 1.5);
      }
    }
  });
});

/**
 * Lado de 1 cubo (1 m em pe, no centro da vaga) em px de tela, no pior pedestal. Mesma projecao da
 * FreeCamera do Babylon (setTarget com up = +y, fov vertical); bate com window.__arena.cubePx()
 * medido no Chromium (17.2 a 17.5 px com o arco antigo de 14 m em 1080p).
 */
function minCubePx(places: ReturnType<typeof arcLayout>, f: CameraFrame, fovY: number, heightPx: number): number {
  const fw = norm(sub(f.target, f.pos));
  const right = norm(cross(fw, { x: 0, y: 1, z: 0 }));
  const up = cross(right, fw);
  const k = heightPx / 2 / Math.tan(fovY / 2);
  const proj = (q: V3) => { const d = sub(q, f.pos); const z = dot(d, fw); return [(dot(d, right) / z) * k, (dot(d, up) / z) * k] as const; };
  let min = Infinity;
  for (const p of places) {
    const a = proj({ x: p.x, y: 1, z: p.z }), b = proj({ x: p.x, y: 2, z: p.z });
    min = Math.min(min, Math.hypot(a[0] - b[0], a[1] - b[1]));
  }
  return min;
}
type V3 = { x: number; y: number; z: number };
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: V3): V3 => { const l = Math.hypot(a.x, a.y, a.z); return { x: a.x / l, y: a.y / l, z: a.z / l }; };

describe('leitura na TV (sofa a 3 m)', () => {
  // Alvo do dono (issue #33, auditoria de jogabilidade): cubo >= 24 px em 1080p e >= 16 px em 720p.
  for (const [w, h, minPx] of [[1920, 1080, 24], [1280, 720, 16]] as const) {
    it(`${w}x${h}: menor cubo >= ${minPx} px com 1 a 7 vagas`, () => {
      const fov = 0.62;
      for (let n = 1; n <= 7; n++) {
        for (const tallest of [0, 2, 12]) {
          for (const goal of [null, 12]) {
            const p = arcLayout(n);
            const px = minCubePx(p, frameCamera(p, tallest, goal, fov, w / h), fov, h);
            expect(px, `${n} vagas, torre ${tallest} m, meta ${goal}`).toBeGreaterThanOrEqual(minPx);
          }
        }
      }
    });
  }
});

describe('interpolacao por tick', () => {
  it('tickAlpha fica em 0..1', () => {
    expect(tickAlpha(100, 104, 102)).toBe(0.5);
    expect(tickAlpha(100, 104, 90)).toBe(0);
    expect(tickAlpha(100, 104, 200)).toBe(1);
    expect(tickAlpha(104, 104, 104)).toBe(1);
  });

  it('o buffer guarda os 2 ultimos e ignora snapshot velho ou repetido', () => {
    const buf = new SnapshotBuffer();
    const s = (tick: number) => ({ ...FIXTURE, tick });
    buf.push(s(4), 0);
    buf.push(s(8), 33);
    buf.push(s(8), 40);
    buf.push(s(6), 41);
    expect([buf.prev?.tick, buf.next?.tick]).toEqual([4, 8]);
    // Atraso de 4 ticks: logo na chegada desenha o prev; 33 ms depois, o next.
    expect(buf.alpha(33)).toBe(0);
    close(buf.alpha(33 + 1000 * 4 / 120), 1);
  });

  it('nlerp vai pelo caminho curto e sai normalizado', () => {
    const out = { x: 0, y: 0, z: 0, w: 0 };
    nlerpQuat({ x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0, w: -1 }, 0.5, out);
    close(out.w * out.w, 1);
    nlerpQuat({ x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }, 0.5, out);
    close(Math.hypot(out.x, out.y, out.z, out.w), 1);
  });
});

describe('snapshot -> instancias', () => {
  it('um cubo por celula, com NFR8 = 8 cubos', () => {
    const { n, b } = fill(FIXTURE);
    const cells = FIXTURE.seats.flatMap((s) => s.bodies).reduce((a, x) => a + PIECE_CELLS[x.kind].length, 0);
    expect(n).toBe(cells);
    expect(FIXTURE.seats.some((s) => s.bodies.some((x) => x.kind === 'NFR8'))).toBe(true);
    expect(b[GROUP_OF.NFR8].count).toBeGreaterThanOrEqual(PIECE_CELLS.NFR8.length);
  });

  it('cor e grupo por PieceKind cobrem todos os tipos (sem fallback)', () => {
    for (const k of Object.keys(PIECE_CELLS) as (keyof typeof PIECE_CELLS)[]) {
      expect(KIND_COLOR[k]).toHaveLength(3);
      expect([0, 1, 2]).toContain(GROUP_OF[k]);
    }
  });

  it('corpo com stress (stress:<id>) fica vermelho', () => {
    const { b } = fill(FIXTURE);
    const id = 9; // fixture: Ciro (vaga 4) marca o corpo 9
    expect(collectStress(FIXTURE, new Set()).has(id)).toBe(true);
    const seen = [0, 0, 0];
    for (const seat of FIXTURE.seats) for (const body of seat.bodies) {
      const g = GROUP_OF[body.kind];
      if (body.id === id) expect(Array.from(b[g].colors.subarray(seen[g]! * 4, seen[g]! * 4 + 3))).toEqual(STRESS_COLOR.map(Math.fround));
      seen[g]! += PIECE_CELLS[body.kind].length;
    }
  });

  it('celula vai para o mundo pelo pedestal no arco (vaga do meio, sem giro)', () => {
    const snap = clone(FIXTURE);
    const seat = snap.seats[3]!;
    const body = seat.bodies[1]!;
    body.pos = { x: 0.5, y: 3, z: 0 };
    body.rot = { x: 0, y: 0, z: 0, w: 1 };
    const { b } = fill(snap);
    const m = firstCubeOf(snap, body.id, b);
    const c = PIECE_CELLS[body.kind][0]!;
    close(m[12]!, 0.5 + c[0], 1e-5);
    close(m[13]!, 3 + c[1], 1e-5);
    close(m[14]!, c[2], 1e-5);
  });

  it('interpola entre 2 snapshots; snap=true e teleporte nao interpolam; hard drop continua liso', () => {
    const at = (y: number, snapFlag = false) => {
      const s = clone(FIXTURE);
      const body = s.seats[0]!.bodies[1]!;
      body.pos = { x: 0, y, z: 0 };
      if (snapFlag) body.snap = true;
      return s;
    };
    const id = FIXTURE.seats[0]!.bodies[1]!.id;
    const yOf = (next: MatchSnapshot, prev: MatchSnapshot, prev2: MatchSnapshot | null = null) =>
      firstCubeOf(next, id, fill(next, prev, 0.5, prev2).b)[13]! - PIECE_CELLS[FIXTURE.seats[0]!.bodies[1]!.kind][0]![1];
    close(yOf(at(10), at(10.2)), 10.1, 1e-5); // movimento pequeno: meio do caminho
    close(yOf(at(10, true), at(10.2)), 10, 1e-5); // snap do servidor: salta
    close(yOf(at(9), at(10)), 9, 1e-5); // 1 m parado antes: teleporte
    close(yOf(at(9), at(10), at(11)), 9.5, 1e-5); // 1 m/snapshot constante (hard drop): liso
    expect(isJump({ x: 0, y: 0, z: 0 }, { x: 0, y: 0.3, z: 0 })).toBe(false);
  });

  it('nao aloca por quadro: o mesmo buffer serve duas chamadas', () => {
    const b = batches();
    for (const x of b) x.ensure(400);
    const ref = b.map((x) => x.matrices);
    const input = {
      next: FIXTURE, alpha: 0.5, prevById: new Map<number, BodySnapshot>(), prev2ById: new Map<number, BodySnapshot>(),
      places: arcLayout(7), shapes: new Map(shapesOf(FIXTURE).map((s) => [s.id, s])),
      stress: new Set<number>(), tints: [], boost: [1, 1, 1] as [number, number, number],
    };
    fillInstances(input, b);
    fillInstances(input, b);
    expect(b.map((x) => x.matrices)).toEqual(ref);
    b.forEach((x, i) => expect(x.matrices).toBe(ref[i]));
  });
});

describe('efeitos', () => {
  it('todo EFFECT_ID tem desenho (selo na vaga ou marca no corpo)', () => {
    for (const id of EFFECT_IDS) {
      const v = effectVisual(id);
      expect(v.badge !== '' || v.onBody, id).toBe(true);
    }
  });

  it('a fixture usa tinta: json-terminal cinza, low-contrast apagado, jelly verde', () => {
    const t = collectTints(FIXTURE, []);
    expect(t[1]).toBe('dim');
    expect(t[3]).toBe('jelly'); // bento: json-terminal e jelly; o ultimo vence
  });
});

describe('eventos -> resposta (espiao no lugar do renderer)', () => {
  it('um quadro lento ou uma perda não consome o nome do lançador antes de o alvo vê-lo', () => {
    const hud = new HudFeedback();
    hud.push(2, 'hit', 'otto', 1600);
    hud.push(2, 'lost', null, 600);
    expect(hud.paint(1, 2500)).toBeUndefined();
    expect(hud.paint(2, 2500)).toMatchObject({ magic: { kind: 'hit', by: 'otto' }, loss: { duration: 600 } });
    expect(hud.paint(2, 3100)?.loss).toBeUndefined();
    expect(hud.paint(2, 4099)?.magic?.by).toBe('otto');
    expect(hud.paint(2, 4100)).toBeUndefined();
    hud.push(2, 'blocked', 'zeno', 1600);
    hud.clear();
    expect(hud.paint(2, 4101)).toBeUndefined();
  });

  const spy = () => {
    const calls: string[] = [];
    const sink: JuiceSink = {
      sound: (id) => calls.push(`sound:${id}`),
      burst: (seat, hard) => calls.push(`burst:${seat}:${hard}`),
      beam: (from, to, who) => calls.push(`beam:${from}->${to}:${who}`),
      flash: (seat, kind, by) => calls.push(`flash:${seat}:${kind}:${by}`),
    };
    return { calls, sink };
  };

  it('cada evento da fixture gera seu efeito', () => {
    const { calls, sink } = spy();
    for (const e of FIXTURE.events) react(e, sink);
    expect(calls).toEqual([
      'sound:land', 'burst:0:false',
      'sound:charge',
      'sound:cast', 'beam:1->3:ivo',
      'sound:hit', 'flash:3:hit:ivo',
      'sound:cast', 'beam:4->4:ciro',
      'sound:blocked', 'flash:5:blocked:hugo',
      'sound:lost', 'flash:6:lost:null',
    ]);
  });

  it('hit sem alvo nao desenha nada; vitoria so na troca de winner', () => {
    const { calls, sink } = spy();
    react({ tick: 1, type: 'hit', from: 0 } as GameEvent, sink);
    expect(calls).toEqual([]);
    expect(wonNow(FIXTURE, { ...FIXTURE, winner: 2 })).toBe(2);
    expect(wonNow({ ...FIXTURE, winner: 2 }, { ...FIXTURE, winner: 2 })).toBeNull();
  });
});

describe('cena de medida', () => {
  it('towerize: 7 vagas, todas com 12 m ou mais, campos da fixture preservados', () => {
    const snap = towerize(FIXTURE, 12).snapshot(FIXTURE.tick, true);
    expect(snap.seats).toHaveLength(7);
    for (const [i, s] of snap.seats.entries()) {
      expect(s.height).toBeGreaterThanOrEqual(12);
      expect(s.effects).toEqual(FIXTURE.seats[i]!.effects);
      expect(s.magic).toEqual(FIXTURE.seats[i]!.magic);
    }
    // Fixture + os 2 supremos light de cueEvents (brisa, bento), na vaga certa.
    expect(snap.events).toEqual([...FIXTURE.events, ...cueEvents(FIXTURE)]);
    expect(cueEvents(FIXTURE).map((e) => `${e.character}@${e.from}`)).toEqual(['brisa@0', 'bento@3']);
  });
});

describe('cor do personagem como texto (HUD, resultado, MAGIA PRONTA)', () => {
  // WCAG 2.x: luminancia relativa e razao de contraste. Texto grande (nome 38 px, resultado 30 px, pilula 20 px, negrito): 3:1.
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * ch(n >> 16) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
  };
  const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

  it('toda cor passa de 3:1 no escuro (sombra preta do HUD, fundo do resultado sobre cena branca) e sob o texto da pilula MAGIA PRONTA', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const pill = /\.hud \.charge \{[^}]*?\bcolor: (#[0-9a-f]{6});/.exec(html)?.[1];
    expect(pill, 'cor do texto de .hud .charge no index.html').toMatch(/^#[0-9a-f]{6}$/);
    // #162: o fundo de .results e translucido sobre a cena. Pior caso: cena branca atras (#000b vira #444).
    const alpha = /\.results \{[^}]*?\bbackground: #000([0-9a-f]);/.exec(html)?.[1];
    expect(alpha, 'fundo #000X de .results no index.html').toMatch(/^[0-9a-f]$/);
    const gray = Math.round(255 * (1 - parseInt(alpha!, 16) / 15));
    const hex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
    const results = hex([gray, gray, gray]);
    // Linha do vencedor (tr.win): fundo translucido por cima soma no fundo do nome. So #rrggbbaa e medido.
    const win = /\.results tr\.win[^{]*\{([^}]*)\}/.exec(html)?.[1] ?? '';
    const tint = /\bbackground(?:-color)?:\s*([^;]+);/.exec(win)?.[1]?.trim();
    if (tint !== undefined) expect(tint, 'fundo de tr.win em #rrggbbaa').toMatch(/^#[0-9a-f]{8}$/);
    const t = tint ? [1, 3, 5, 7].map((i) => parseInt(tint.slice(i, i + 2), 16)) : null;
    const winner = t ? hex([0, 1, 2].map((i) => gray + (t[i]! - gray) * t[3]! / 255)) : results;
    for (const [who, c] of Object.entries(CHARACTER_COLOR)) {
      expect(ratio(c, '#000000'), `${who} ${c} no escuro`).toBeGreaterThanOrEqual(3);
      expect(ratio(c, results), `${who} ${c} no resultado sobre cena branca (${results})`).toBeGreaterThanOrEqual(3);
      expect(ratio(c, winner), `${who} ${c} na linha do vencedor sobre cena branca (${winner})`).toBeGreaterThanOrEqual(3);
      expect(ratio(c, pill!), `${who} ${c} sob o texto ${pill}`).toBeGreaterThanOrEqual(3);
    }
  });
});
