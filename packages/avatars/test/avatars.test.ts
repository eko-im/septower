// Os 10 bonequinhos montam sem erro no NullEngine (sem GPU), cada um com silhueta, cor e acessorios proprios.
import { describe, expect, test } from 'vitest';
import { Mesh, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { ROSTER } from '../../shared/src/roster.js';
import { CHARACTER_COLOR } from '../../../apps/arena/src/look.js';
import { AVATARS, SKIN_RANGE, TOY_SKIN, rgb } from '../src/spec.js';
import { avatarMaterials, buildAvatar, type BuiltAvatar } from '../src/build.js';
import { AvatarCrew } from '../src/crew.js';
import { FLINCH_SECONDS, moodOf, poseAt } from '../src/pose.js';
import { portraitSvg, portraitUrl } from '../src/portrait.js';

function world(): Scene {
  return new Scene(new NullEngine());
}

/** Caixa do boneco inteiro (m): largura, altura, fundura. */
function extent(a: BuiltAvatar): [number, number, number] {
  let min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
  a.root.computeWorldMatrix(true);
  for (const m of a.meshes) {
    m.computeWorldMatrix(true);
    m.refreshBoundingInfo();
    const bb = m.getBoundingInfo().boundingBox;
    min = Vector3.Minimize(min, bb.minimumWorld);
    max = Vector3.Maximize(max, bb.maximumWorld);
  }
  const d = max.subtract(min);
  return [d.x, d.y, d.z];
}

const ids = ROSTER.map((c) => c.id);

describe('bonequinhos', () => {
  const scene = world();
  const mats = avatarMaterials(scene);
  const built = new Map(ids.map((id) => [id, buildAvatar(scene, id, mats)] as const));

  test('o elenco tem 12 e cada um tem boneco (tirar 1 do AVATARS quebra aqui)', () => {
    expect(ids).toHaveLength(12);
    for (const id of ids) {
      expect(AVATARS[id], id).toBeDefined();
      const a = built.get(id)!;
      expect(a.meshes.length, id).toBeGreaterThan(4);
      for (const m of a.meshes) expect(m.getTotalVertices(), m.name).toBeGreaterThan(0);
    }
    expect(Object.keys(AVATARS).sort()).toEqual([...ids].sort());
  });

  test('cada acessorio do texto do elenco existe como malha', () => {
    for (const id of ids) {
      const a = built.get(id)!;
      expect(AVATARS[id].props.length, id).toBeGreaterThanOrEqual(2);
      for (const p of AVATARS[id].props) {
        const ms = a.props.get(p);
        expect(ms?.length, `${id}:${p}`).toBeGreaterThan(0);
        for (const m of ms!) {
          expect(m.name.startsWith(`${id}:prop:${p}:`)).toBe(true);
          expect(m.getTotalVertices()).toBeGreaterThan(0);
          expect(scene.getMeshByName(m.name)).toBe(m);
        }
      }
    }
  });

  test('silhuetas diferentes: nenhum par com a mesma caixa (tolerancia 3 cm) ', () => {
    const boxes = ids.map((id) => [id, extent(built.get(id)!)] as const);
    for (const [, [w, h]] of boxes) {
      // Chibi legivel na TV: entre 1,8 e 3,2 m (antes da escala da arena), mais alto que largo.
      expect(h).toBeGreaterThan(1.8);
      expect(h).toBeLessThan(3.2);
      expect(w).toBeGreaterThan(0.8);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, ea] = boxes[i]!, [b, eb] = boxes[j]!;
        const same = ea.every((v, k) => Math.abs(v - eb[k]!) < 0.03);
        expect(same, `${a} e ${b} com a mesma silhueta ${ea.map((v) => v.toFixed(2))}`).toBe(false);
      }
    }
  });

  test('cores diferentes: a roupa (tronco + acento) de cada um e unica, e o acento bate com a cor da arena', () => {
    const dist = (x: string, y: string) => { const a = rgb(x), b = rgb(y); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
    for (const id of ids) expect(AVATARS[id].accent, id).toBe(CHARACTER_COLOR[id]);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = AVATARS[ids[i]!], b = AVATARS[ids[j]!];
        expect(dist(a.top, b.top) + dist(a.accent, b.accent), `${ids[i]} x ${ids[j]}`).toBeGreaterThan(0.25);
      }
    }
  });

  test('as cores sao pintadas no vertice (o 3D usa a cor do spec)', () => {
    const a = built.get('samuel')!;
    const torso = a.meshes.find((m) => m.name === 'samuel:body:matte')!;
    const col = torso.getVerticesData('color')!;
    const want = rgb(AVATARS.samuel.top);
    let found = false;
    for (let i = 0; i < col.length; i += 4) if (Math.abs(col[i]! - want[0]) < 1e-3 && Math.abs(col[i + 1]! - want[1]) < 1e-3) found = true;
    expect(found).toBe(true);
  });

  test('detalhe baixo (8 lados) monta com menos vertices', () => {
    const s2 = world();
    const lo = buildAvatar(s2, 'emilson', avatarMaterials(s2), 8);
    const hi = built.get('emilson')!;
    const n = (a: BuiltAvatar) => a.meshes.reduce((t, m) => t + m.getTotalVertices(), 0);
    expect(n(lo)).toBeLessThan(n(hi) * 0.6);
  });
});

describe('tracos reais (Emilson, Frederico, Suleiman)', () => {
  const scene = world();
  const mats = avatarMaterials(scene);
  const lum = (hex: string) => { const [r, g, b] = rgb(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  /** Malha do acessorio montada de verdade (nao so listada no spec). */
  const has = (id: 'emilson' | 'frederico' | 'suleiman', p: string) => {
    const a = buildAvatar(scene, id, mats);
    return a.meshes.some((m) => m.name.startsWith(`${id}:prop:${p}:`) && m.getTotalVertices() > 0);
  };

  test('pele: todos dentro da faixa de vinil; quem tem traco real tem tom proprio, o resto o tom unico', () => {
    for (const id of ids) {
      const l = lum(AVATARS[id].skin);
      expect(l, id).toBeGreaterThanOrEqual(SKIN_RANGE.min);
      expect(l, id).toBeLessThanOrEqual(SKIN_RANGE.max);
    }
    for (const id of ['emilson', 'frederico', 'suleiman'] as const) expect(AVATARS[id].skin, id).not.toBe(TOY_SKIN);
    expect(lum(AVATARS.suleiman.skin)).toBeLessThan(lum(AVATARS.frederico.skin));
    for (const id of ids.filter((x) => !['emilson', 'frederico', 'suleiman'].includes(x))) expect(AVATARS[id].skin, id).toBe(TOY_SKIN);
    // A cabeca 3D e o retrato usam a pele do spec, em todos (o pixel-diff da arena nao ve o rosto: e pequeno
    // demais para o limite de 0,02%, e Emilson e Suleiman nem estao na fixture).
    for (const id of ids) {
      const head = buildAvatar(scene, id, mats).meshes.find((m) => m.name === `${id}:head:matte`)!;
      const col = head.getVerticesData('color')!;
      const want = rgb(AVATARS[id].skin);
      expect(Math.abs(col[0]! - want[0]) + Math.abs(col[1]! - want[1]) + Math.abs(col[2]! - want[2]), id).toBeLessThan(1e-3);
      expect(portraitSvg(id), id).toContain(`r="25" fill="${AVATARS[id].skin}"`);
    }
  });

  test('Emilson: oculos finos, cavanhaque e fios grisalhos, moletom mostarda; olhos a mostra', () => {
    for (const p of ['thin-glasses', 'goatee', 'grey-temples', 'hoodie']) {
      expect(has('emilson', p), p).toBe(true);
      expect(portraitSvg('emilson'), p).toContain(`data-prop="${p}"`);
    }
    const [r, g, b] = rgb(AVATARS.emilson.top);
    expect(r > g && g > b && r - b > 0.4, 'mostarda').toBe(true);
    expect(AVATARS.emilson.hairStyle).toBe('buzz');
    expect(portraitSvg('emilson')).toContain('fill="#1a1420"');
  });

  test('Frederico: cabelo com entradas, barba por fazer, camisa xadrez, fone com fio, sem oculos', () => {
    for (const p of ['plaid-shirt', 'stubble', 'wired-earbuds']) {
      expect(has('frederico', p), p).toBe(true);
      expect(portraitSvg('frederico'), p).toContain(`data-prop="${p}"`);
    }
    expect(AVATARS.frederico.hairStyle).toBe('receding');
    // Entrada no retrato: pele por cima da touca de cabelo.
    expect(portraitSvg('frederico').match(new RegExp(`<ellipse[^>]*fill="${AVATARS.frederico.skin}"`, 'g'))).toHaveLength(2);
    expect(AVATARS.frederico.props.some((p) => p.includes('glasses'))).toBe(false);
  });

  test('Suleiman: o PC existe em 3D e não encobre a xícara nem o pires no retrato', () => {
    expect(has('suleiman', 'retro-pc')).toBe(true);
    const svg = portraitSvg('suleiman');
    const drawing = (prop: string) => svg.match(new RegExp(`<g data-prop="${prop}">(.*?)</g>`, 's'))?.[1] ?? '';
    const pc = [...drawing('retro-pc').matchAll(/<rect x="([\d.]+)"[^>]*?width="([\d.]+)"/g)];
    const cup = drawing('espresso');
    const body = cup.match(/<rect x="([\d.]+)"/);
    const saucer = cup.match(/<ellipse cx="([\d.]+)"[^>]*?rx="([\d.]+)"/);
    expect(pc).toHaveLength(3); // gabinete, tela e teclado
    expect(body).not.toBeNull();
    expect(saucer).not.toBeNull();
    const rightEdge = Math.max(...pc.map(([, x, w]) => Number(x) + Number(w)));
    expect(rightEdge).toBeLessThan(Math.min(Number(body![1]), Number(saucer![1]) - Number(saucer![2])));
  });
});

describe('pose', () => {
  test('parado respira, comemora com bracos no alto, susto inclina para tras e passa', () => {
    const idle = poseAt(0.4, 0, null, false);
    expect(Math.abs(idle.armR)).toBeLessThan(0.5);
    const cheer = poseAt(0.3, 0, null, true);
    expect(cheer.armR).toBeGreaterThan(2);
    expect(cheer.armL).toBeLessThan(-2);
    expect(cheer.y).toBeGreaterThan(0.3);
    const hit = poseAt(0.4, 0, 0.12, false);
    expect(hit.lean).toBeLessThan(-0.3);
    expect(hit.hurt).toBeCloseTo(1);
    expect(poseAt(0.4, 0, FLINCH_SECONDS + 0.01, false).hurt).toBe(0);
    expect(moodOf(0.1, true)).toBe('flinch');
    expect(moodOf(null, true)).toBe('cheer');
    expect(moodOf(5, false)).toBe('idle');
  });
});

describe('tropa na arena', () => {
  const places = Array.from({ length: 7 }, (_, i) => ({ x: (i - 3) * 14, z: 0, yaw: 0 }));

  test('1 boneco por vaga com personagem, ao lado do pedestal; vitoria comemora; magia assusta', () => {
    const scene = world();
    const crew = new AvatarCrew(scene);
    crew.setCharacters(['suleiman', 'lauma', null, 'samuel', 'pablo', 'aurelio', 'emilson']);
    expect(crew.count).toBe(6);
    crew.update(places, 0, false);
    const root = scene.getTransformNodeByName('avatar:samuel')!;
    expect(root.position.x).toBeCloseTo(places[3]!.x + 3.7);
    expect(root.position.y).toBe(-1);
    crew.setWinner(3);
    crew.flinch(1);
    crew.update(places, 50, false);
    expect(crew.moods()).toEqual(['idle', 'flinch', null, 'cheer', 'idle', 'idle', 'idle']);
    // Susto acaba (quadros de 100 ms; o passo e limitado a 0,1 s); a troca de personagem refaz so aquela vaga.
    for (let ms = 150; ms <= 1050; ms += 100) crew.update(places, ms, false);
    expect(crew.moods()[1]).toBe('idle');
    const before = scene.meshes.length;
    crew.setCharacters(['suleiman', 'fernando', null, 'samuel', 'pablo', 'aurelio', 'emilson']);
    expect(scene.getTransformNodeByName('avatar:lauma')).toBeNull();
    expect(scene.getTransformNodeByName('avatar:fernando')).not.toBeNull();
    expect(scene.meshes.length).toBeGreaterThan(before * 0.8);
    // Menos vagas: boneco a mais some.
    crew.setCharacters(['suleiman']);
    expect(crew.count).toBe(1);
    expect(scene.meshes.filter((m) => m.name.startsWith('samuel:'))).toHaveLength(0);
  });

  test('cena congelada: pose fixa (mesmo quadro em 2 instantes) e susto no pico', () => {
    const scene = world();
    const crew = new AvatarCrew(scene);
    crew.setCharacters(['rogerio', 'nelcael']);
    crew.flinch(0);
    crew.update(places, 0, true);
    const body = scene.getTransformNodeByName('rogerio:body')!;
    const lean = body.rotation.x;
    crew.update(places, 5000, true);
    expect(body.rotation.x).toBe(lean);
    expect(lean).toBeLessThan(-0.3);
    const m = scene.meshes.find((x) => x.name === 'rogerio:body:matte') as Mesh;
    expect(m.renderOverlay).toBe(true);
  });

  test('qualidade baixa refaz a tropa com menos vertices', () => {
    const scene = world();
    const crew = new AvatarCrew(scene);
    crew.setCharacters(['frederico', 'fernando']);
    const n = () => scene.meshes.reduce((t, m) => t + m.getTotalVertices(), 0);
    const hi = n();
    crew.setQuality('low');
    expect(crew.count).toBe(2);
    expect(n()).toBeLessThan(hi * 0.6);
  });
});

describe('retrato do celular', () => {
  test('SVG valido por personagem, diferente dos outros, com a cor e os acessorios', () => {
    const seen = new Set<string>();
    for (const id of ids) {
      const svg = portraitSvg(id);
      expect(svg.startsWith('<svg ')).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
      expect(svg).toContain(`data-character="${id}"`);
      expect(svg).toContain(AVATARS[id].accent);
      // Tags abrem e fecham (as que nao sao auto-fechadas).
      const open = (svg.match(/<(g|svg|text)\b/g) ?? []).length;
      const close = (svg.match(/<\/(g|svg|text)>/g) ?? []).length;
      expect(open, id).toBe(close);
      expect(svg).not.toMatch(/<image|href=|<script/);
      seen.add(svg);
      expect(portraitUrl(id).startsWith('data:image/svg+xml')).toBe(true);
    }
    expect(seen.size).toBe(ids.length);
    expect(portraitSvg('aurelio')).toContain('REOPENED');
    expect(portraitSvg('samuel')).toContain('>PG<');
  });
});
