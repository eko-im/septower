// Cada personagem do elenco monta no NullEngine (sem GPU), com sua silhueta, cor e acessórios.
import { assert, describe, expect, test } from 'vitest';
import { Mesh, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { ROSTER } from '../../shared/src/roster.js';
import { CHARACTER_COLOR } from '../../../apps/arena/src/look.js';
import { AVATARS, KNIT_STRIPES, SKIN_RANGE, TOY_SKIN, rgb } from '../src/spec.js';
import { RIG, avatarMaterials, buildAvatar, type BuiltAvatar } from '../src/build.js';
import { AvatarCrew, HIPS } from '../src/crew.js';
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

  test('cada personagem do elenco tem boneco (tirar 1 do AVATARS quebra aqui)', () => {
    expect(new Set(ids).size).toBe(ids.length);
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
    const a = built.get('bento')!;
    const torso = a.meshes.find((m) => m.name === 'bento:body:matte')!;
    const col = torso.getVerticesData('color')!;
    const want = rgb(AVATARS.bento.top);
    let found = false;
    for (let i = 0; i < col.length; i += 4) if (Math.abs(col[i]! - want[0]) < 1e-3 && Math.abs(col[i + 1]! - want[1]) < 1e-3) found = true;
    expect(found).toBe(true);
  });

  test('detalhe baixo (8 lados) monta com menos vertices', () => {
    const s2 = world();
    const lo = buildAvatar(s2, 'tavio', avatarMaterials(s2), 8);
    const hi = built.get('tavio')!;
    const n = (a: BuiltAvatar) => a.meshes.reduce((t, m) => t + m.getTotalVertices(), 0);
    expect(n(lo)).toBeLessThan(n(hi) * 0.6);
  });
});

describe('tracos do elenco ficticio', () => {
  const scene = world();
  const mats = avatarMaterials(scene);
  const lum = (hex: string) => { const [r, g, b] = rgb(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  /** Malha do acessorio montada de verdade (nao so listada no spec). */
  const has = (id: (typeof ids)[number], p: string) => {
    const a = buildAvatar(scene, id, mats);
    return a.meshes.some((m) => m.name.startsWith(`${id}:prop:${p}:`) && m.getTotalVertices() > 0);
  };

  test('pele: todos com o tom unico de vinil, dentro da faixa; 3D e retrato usam a pele do spec', () => {
    for (const id of ids) {
      const l = lum(AVATARS[id].skin);
      expect(l, id).toBeGreaterThanOrEqual(SKIN_RANGE.min);
      expect(l, id).toBeLessThanOrEqual(SKIN_RANGE.max);
      expect(AVATARS[id].skin, id).toBe(TOY_SKIN);
      const head = buildAvatar(scene, id, mats).meshes.find((m) => m.name === `${id}:head:matte`)!;
      const col = head.getVerticesData('color')!;
      const want = rgb(AVATARS[id].skin);
      expect(Math.abs(col[0]! - want[0]) + Math.abs(col[1]! - want[1]) + Math.abs(col[2]! - want[2]), id).toBeLessThan(1e-3);
      expect(portraitSvg(id), id).toContain(`r="25" fill="${AVATARS[id].skin}"`);
    }
  });

  /** Traco no 3D (malha montada) e no retrato (data-prop). */
  const both = (id: (typeof ids)[number], p: string) => {
    expect(has(id, p), `${id} 3D ${p}`).toBe(true);
    expect(portraitSvg(id), `${id} retrato ${p}`).toContain(`data-prop="${p}"`);
  };
  /** Cabelo do retrato com o estilo do spec. */
  const hairIn = (id: (typeof ids)[number], style: string) => expect(portraitSvg(id), `${id} cabelo`).toContain(`data-hair="${style}"`);
  /** A malha do cabelo existe no 3D (careca: nao existe). */
  const hairMesh = (id: (typeof ids)[number]) => buildAvatar(scene, id, mats).meshes.some((m) => m.name === `${id}:head:matte`
    && (m.getVerticesData('color') ?? []).some((_, i, a) => i % 4 === 0 && Math.abs(a[i]! - rgb(AVATARS[id].hair)[0]) < 1e-3 && Math.abs(a[i + 1]! - rgb(AVATARS[id].hair)[1]) < 1e-3));

  test('Dorval: cabelo grisalho penteado, oculos redondos, barba por fazer, terno', () => {
    for (const p of ['round-glasses', 'stubble']) both('dorval', p);
    expect(has('dorval', 'suit')).toBe(true);
    expect(AVATARS.dorval.hairStyle).toBe('slick');
    expect(hairMesh('dorval')).toBe(true);
  });

  test('Tavio: topete castanho, moletom, barba por fazer e 3 drones', () => {
    for (const p of ['hoodie', 'stubble']) both('tavio', p);
    for (const p of ['drone-scout', 'drone-builder', 'drone-critic']) expect(has('tavio', p), p).toBe(true);
    expect(AVATARS.tavio.hairStyle).toBe('swoop');
  });

  test('Hugo: raspado claro, oculos finos, camiseta azul, corpo robusto', () => {
    both('hugo', 'thin-glasses');
    expect(AVATARS.hugo.hairStyle).toBe('buzz');
    const [r, g, b] = rgb(AVATARS.hugo.top);
    expect(b > r && b > g, 'azul').toBe(true);
    expect(AVATARS.hugo.build.width, 'robusto').toBeGreaterThanOrEqual(1.15);
  });

  test('Zeno: cachos ruivos, cavanhaque, camiseta mostarda, oculos RGB', () => {
    for (const p of ['rgb-glasses', 'goatee']) both('zeno', p);
    expect(AVATARS.zeno.hairStyle).toBe('curly');
    expect(portraitSvg('zeno')).toContain(`<g data-prop="goatee" fill="${AVATARS.zeno.beard}"`);
    expect(lum(AVATARS.zeno.top), 'camiseta clara').toBeGreaterThan(0.4);
  });

  test('Bento: dreads longos loiros, barba curta ruiva, muito musculoso', () => {
    for (const p of ['short-beard', 'muscles']) both('bento', p);
    expect(has('bento', 'db-shield')).toBe(true);
    hairIn('bento', 'dreads');
    expect(hairMesh('bento'), 'dreads com malha de cabelo').toBe(true);
    const [r, g, b] = rgb(AVATARS.bento.hair);
    expect(lum(AVATARS.bento.hair), 'loiro: cabelo claro').toBeGreaterThan(0.6);
    expect(r > g && g > b, 'loiro: tom quente').toBe(true);
    // Dreads longos descem abaixo do ombro no 3D (y < -0,8 ao lado do rosto) e no retrato (mecha ate y >= 80).
    const pos = buildAvatar(scene, 'bento', mats).meshes.find((x) => x.name === 'bento:head:matte')!.getVerticesData('position')!;
    let low = 0;
    for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i]!) > 0.4 && pos[i + 1]! < -0.8) low++;
    expect(low, 'dreads longos no 3D').toBeGreaterThan(20);
    const ends = [...portraitSvg('bento').matchAll(/data-hair="dreads" x="[\d.-]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)"/g)].map((m) => Number(m[1]) + Number(m[2]));
    expect(Math.max(...ends), 'dreads longos no retrato').toBeGreaterThanOrEqual(80);
    expect(AVATARS.bento.build.width, 'largo').toBeGreaterThanOrEqual(1.4);
    // Musculoso: bracos mais grossos que os de quem nao e.
    const arm = (id: 'bento' | 'brisa') => {
      const m = buildAvatar(scene, id, mats).meshes.find((x) => x.name === `${id}:armR:matte`)!;
      m.refreshBoundingInfo();
      return m.getBoundingInfo().boundingBox.extendSize.x;
    };
    expect(arm('bento')).toBeGreaterThan(arm('brisa') * 1.4);
  });

  test('Ivo: espetado preto, barba por fazer, todo de preto', () => {
    both('ivo', 'stubble');
    expect(AVATARS.ivo.hairStyle).toBe('spiky');
    expect(lum(AVATARS.ivo.hair), 'cabelo preto').toBeLessThan(0.1);
    expect(lum(AVATARS.ivo.top), 'preto').toBeLessThan(0.1);
  });

  test('Brisa: coque ruivo, malha em V e mãos na cintura', () => {
    expect(AVATARS.brisa.hairStyle).toBe('bun');
    const figure = buildAvatar(scene, 'brisa', mats);
    try {
      const band = figure.props.get('chevron-knit')?.[0];
      assert.isDefined(band, 'Brisa: a malha 3D precisa conter as faixas em V');
      const xyz = band.getVerticesData('position')!, colors = band.getVerticesData('color')!;
      for (const stripe of Object.values(KNIT_STRIPES)) {
        const [r, g, b] = rgb(stripe), middle: number[] = [], sides: number[] = [];
        for (let v = 0; v < band.getTotalVertices(); v++) {
          const i = 4 * v, j = 3 * v;
          if (Math.abs(colors[i]! - r) + Math.abs(colors[i + 1]! - g) + Math.abs(colors[i + 2]! - b) > 0.001) continue;
          const x = Math.abs(xyz[j]!);
          if (x < 0.01) middle.push(xyz[j + 1]!);
          if (x > 0.24) sides.push(xyz[j + 1]!);
        }
        expect(middle.length).toBeGreaterThan(0);
        expect(sides.length).toBeGreaterThan(0);
        expect(Math.min(...sides) - Math.min(...middle)).toBeGreaterThan(0.1);
        expect(portraitSvg('brisa')).toContain(`fill="${stripe}"`);
      }
    } finally { figure.root.dispose(false, false); }
    expect(AVATARS.brisa.idle).toBe('hands-on-hips');
    const s2 = world();
    const crew = new AvatarCrew(s2);
    crew.setCharacters(['brisa', 'otto']);
    crew.update([{ x: 0, z: 0, yaw: 0 }, { x: 14, z: 0, yaw: 0 }], 0, true);
    const arm = (id: string) => s2.getTransformNodeByName(`${id}:armR`)!.rotation.z;
    expect(arm('brisa') - arm('otto')).toBeGreaterThan(HIPS - 0.15); // a respiracao muda um pouco por vaga
    crew.setWinner(0);
    crew.update([{ x: 0, z: 0, yaw: 0 }, { x: 14, z: 0, yaw: 0 }], 10, true);
    expect(arm('brisa')).toBeGreaterThan(2);
  });

  test('Jonas: cachos escuros, bigode, camiseta telha, rolo de cabo de rede', () => {
    for (const p of ['mustache', 'cable-reel']) both('jonas', p);
    expect(AVATARS.jonas.hairStyle).toBe('curly');
    const [r, g, b] = rgb(AVATARS.jonas.top);
    expect(r > g && g > b, 'telha').toBe(true);
  });

  test('Yara: cachos longos escuros, oculos finos, colares e aneis dourados', () => {
    for (const p of ['thin-glasses', 'gold-necklaces', 'gold-rings']) both('yara', p);
    hairIn('yara', 'long-curls');
    expect(lum(AVATARS.yara.hair), 'cabelo escuro').toBeLessThan(0.2);
    // Cachos longos descem abaixo do ombro no 3D (y < -0,8 ao lado do rosto); o coque da Brisa nao.
    const low = (id: 'yara' | 'brisa') => {
      const pos = buildAvatar(scene, id, mats).meshes.find((x) => x.name === `${id}:head:matte`)!.getVerticesData('position')!;
      let n = 0;
      for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i]!) > 0.4 && pos[i + 1]! < -0.8) n++;
      return n;
    };
    expect(low('yara')).toBeGreaterThan(20);
    expect(low('brisa')).toBe(0);
  });

  test('Nilo: forca do Hugo (mesmo corpo e meio blazer), cabelo volumoso, oculos redondos, diagrama de solucao', () => {
    for (const p of ['round-glasses', 'solution-diagram']) both('nilo', p);
    expect(has('nilo', 'half-blazer')).toBe(true);
    expect(AVATARS.nilo.build).toEqual(AVATARS.hugo.build);
    expect(AVATARS.hugo.props).toContain('half-blazer');
    hairIn('nilo', 'afro');
    expect(AVATARS.nilo.hairStyle).not.toBe(AVATARS.hugo.hairStyle);
    expect(AVATARS.nilo.hair).not.toBe(AVATARS.hugo.hair);
    expect(AVATARS.nilo.top).not.toBe(AVATARS.hugo.top);
  });

  test('Lia: forca do Ciro (mesmo corpo, calca e oculos redondos), chanel cacheado, lista de requisitos', () => {
    for (const p of ['round-glasses', 'req-scroll']) both('lia', p);
    expect(AVATARS.lia.build).toEqual(AVATARS.ciro.build);
    expect(AVATARS.lia.bottom).toBe(AVATARS.ciro.bottom);
    expect(AVATARS.ciro.props).toContain('round-glasses');
    hairIn('lia', 'curly-bob');
    expect(AVATARS.lia.hairStyle).not.toBe(AVATARS.ciro.hairStyle);
    expect(AVATARS.lia.top).not.toBe(AVATARS.ciro.top);
  });

  test('Rita: coque escuro, headset com microfone, nada dos cabos do Jonas', () => {
    for (const p of ['headset', 'support-ticket']) both('rita', p);
    hairIn('rita', 'bun');
    for (const p of AVATARS.jonas.props) expect(AVATARS.rita.props).not.toContain(p);
  });

  test('Ari: o proprio bot (nao o domador de drones do Tavio): cabeca de robo com antena, painel de LEDs e balao digitando', () => {
    for (const p of ['chest-panel', 'typing-bubble']) both('ari', p);
    hairIn('ari', 'robot');
    expect(buildAvatar(scene, 'ari', mats).meshes.some((m) => m.name === 'ari:head:metal' && m.getTotalVertices() > 0)).toBe(true);
    for (const p of AVATARS.tavio.props) expect(AVATARS.ari.props).not.toContain(p);
  });

  test('Vera: coque grisalho, oculos de armacao grossa e pilha de pastas', () => {
    for (const p of ['thick-glasses', 'folder-stack']) both('vera', p);
    hairIn('vera', 'bun');
    expect(hairMesh('vera')).toBe(true);
  });

  test('Félix: entradas na testa, colarinho branco e calculadora', () => {
    for (const p of ['shirt-collar', 'calculator']) both('felix', p);
    expect(AVATARS.felix.hairStyle).toBe('receding');
    expect(hairMesh('felix')).toBe(true);
  });

  test('Gilda: chanel cacheado prateado, lapis atras da orelha e livro-razao (nada da Lia)', () => {
    for (const p of ['ear-pencil', 'ledger-book']) both('gilda', p);
    hairIn('gilda', 'curly-bob');
    expect(hairMesh('gilda')).toBe(true);
    for (const p of AVATARS.lia.props) expect(AVATARS.gilda.props).not.toContain(p);
  });

  test('Pedro: cabelo raspado, bone e boleto com codigo de barras', () => {
    for (const p of ['cap', 'barcode-slip']) both('pedro', p);
    expect(AVATARS.pedro.hairStyle).toBe('buzz');
    expect(hairMesh('pedro')).toBe(true);
  });

  test('Olga: cabelo preto liso penteado, broche de balanca e codigo de leis', () => {
    for (const p of ['scales-pin', 'law-code']) both('olga', p);
    expect(AVATARS.olga.hairStyle).toBe('slick');
    expect(hairMesh('olga')).toBe(true);
    expect(lum(AVATARS.olga.hair), 'cabelo preto').toBeLessThan(0.1);
  });

  test('Mara: cachos longos acobreados, cracha no cordao e prancheta da pesquisa de clima', () => {
    for (const p of ['id-lanyard', 'survey-board']) both('mara', p);
    expect(AVATARS.mara.hairStyle).toBe('long-curls');
    expect(hairMesh('mara')).toBe(true);
  });

  test('Raul: topete castanho escuro, gravata e celular na mao', () => {
    for (const p of ['necktie', 'smartphone']) both('raul', p);
    expect(AVATARS.raul.hairStyle).toBe('swoop');
    expect(hairMesh('raul')).toBe(true);
  });

  test('Caio: cabelo curto grisalho, oculos escuros e mala de amostras', () => {
    for (const p of ['sunglasses', 'sample-case']) both('caio', p);
    expect(AVATARS.caio.hairStyle).toBe('buzz');
    expect(hairMesh('caio')).toBe(true);
  });

  test('so o elenco tem boneco: ninguem fora do elenco', () => {
    expect(Object.keys(AVATARS)).toHaveLength(ids.length);
    expect(Object.keys(AVATARS).sort()).toEqual([...ids].sort());
  });

  test('sem marca de tecnologia: escudo, selo e prancheta sao genericos', () => {
    expect(portraitSvg('bento')).not.toMatch(/>PG</);
    for (const id of ids) expect(AVATARS[id].look, id).not.toMatch(/postgres|angular|aws/i);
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
    crew.setCharacters(['dorval', 'brisa', null, 'bento', 'ivo', 'ciro', 'tavio']);
    expect(crew.count).toBe(6);
    crew.update(places, 0, false);
    const root = scene.getTransformNodeByName('avatar:bento')!;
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
    crew.setCharacters(['dorval', 'zeno', null, 'bento', 'ivo', 'ciro', 'tavio']);
    expect(scene.getTransformNodeByName('avatar:brisa')).toBeNull();
    expect(scene.getTransformNodeByName('avatar:zeno')).not.toBeNull();
    expect(scene.meshes.length).toBeGreaterThan(before * 0.8);
    // Menos vagas: boneco a mais some.
    crew.setCharacters(['dorval']);
    expect(crew.count).toBe(1);
    expect(scene.meshes.filter((m) => m.name.startsWith('bento:'))).toHaveLength(0);
  });

  test('cena congelada: pose fixa (mesmo quadro em 2 instantes) e susto no pico', () => {
    const scene = world();
    const crew = new AvatarCrew(scene);
    crew.setCharacters(['dimas', 'otto']);
    crew.flinch(0);
    crew.update(places, 0, true);
    const body = scene.getTransformNodeByName('dimas:body')!;
    const lean = body.rotation.x;
    crew.update(places, 5000, true);
    expect(body.rotation.x).toBe(lean);
    expect(lean).toBeLessThan(-0.3);
    const m = scene.meshes.find((x) => x.name === 'dimas:body:matte') as Mesh;
    expect(m.renderOverlay).toBe(true);
  });

  test('qualidade baixa refaz a tropa com menos vertices', () => {
    const scene = world();
    const crew = new AvatarCrew(scene);
    crew.setCharacters(['hugo', 'zeno']);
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
    expect(portraitSvg('ciro')).toContain('REOPENED');
    expect(portraitSvg('bento')).toContain('>DB<');
  });
});
