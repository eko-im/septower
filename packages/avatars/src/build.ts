// Monta 1 bonequinho chibi so com primitivas do Babylon (sem arquivo de modelo, sem download).
// Cor por vertice + 3 materiais PBR divididos por todos (fosco, metal, luz): poucos materiais, poucas trocas.
// Cada parte que se move (corpo, cabeca, bracos, orbita) vira 1 malha por material; cada acessorio vira
// a sua propria malha `<id>:prop:<nome>:<material>` (o teste procura por esse nome).
import { Color3, Mesh, MeshBuilder, PBRMaterial, TransformNode, Vector3, VertexBuffer, type Scene } from '@babylonjs/core';
import type { CharacterId } from '@septower/shared/view';
import { AVATARS, KNIT_STRIPES, rgb, type AvatarSpec, type HairStyle, type PropId } from './spec.js';

export type MatKind = 'matte' | 'metal' | 'glow';
export type PartId = 'body' | 'head' | 'armL' | 'armR' | 'orbit';

export interface AvatarMaterials {
  matte: PBRMaterial;
  metal: PBRMaterial;
  glow: PBRMaterial;
}

/** Os 3 materiais da tropa inteira. A cor vem do vertice. */
export function avatarMaterials(scene: Scene): AvatarMaterials {
  const make = (name: string, metallic: number, roughness: number, unlit: boolean) => {
    const m = new PBRMaterial(`avatar-${name}`, scene);
    m.albedoColor = new Color3(1, 1, 1);
    m.metallic = metallic;
    m.roughness = roughness;
    m.unlit = unlit;
    // Boneco de vinil le claro mesmo contra o ceu do por do sol (medido no screenshot: com 1/1 a pele saia marrom).
    m.directIntensity = 1.5;
    m.environmentIntensity = 1.6;
    return m;
  };
  // Fosco com um pouco de brilho (vinil); metal para armadura e drones; luz sem sombra (o bloom pega).
  return { matte: make('matte', 0, 0.5, false), metal: make('metal', 0.85, 0.28, false), glow: make('glow', 0, 1, true) };
}

export interface BuiltAvatar {
  id: CharacterId;
  root: TransformNode;
  parts: Record<PartId, TransformNode>;
  meshes: Mesh[];
  props: Map<PropId, Mesh[]>;
}

/** Medidas do esqueleto (m, antes da escala da raiz). */
export const RIG = {
  headY: 1.72, headR: 0.525, shoulderY: 1.12, waistY: 0.55, hand: new Vector3(0, -0.5, 0.06),
} as const;

type Owner = { part: PartId } | { prop: PropId; part: PartId };

class Kit {
  readonly buckets = new Map<string, { owner: Owner; mat: MatKind; list: Mesh[] }>();
  constructor(readonly scene: Scene, readonly seg: number) {}

  private put(m: Mesh, owner: Owner, mat: MatKind, hex: string, boost: number): Mesh {
    const n = m.getTotalVertices();
    const [r, g, b] = rgb(hex);
    const col = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { col[i * 4] = r * boost; col[i * 4 + 1] = g * boost; col[i * 4 + 2] = b * boost; col[i * 4 + 3] = 1; }
    m.setVerticesData(VertexBuffer.ColorKind, col);
    const key = 'prop' in owner ? `prop:${owner.prop}:${mat}` : `${owner.part}:${mat}`;
    let bucket = this.buckets.get(key);
    if (!bucket) { bucket = { owner, mat, list: [] }; this.buckets.set(key, bucket); }
    bucket.list.push(m);
    return m;
  }

  private at(m: Mesh, p: readonly number[], rot: readonly number[] = [0, 0, 0], scale: readonly number[] = [1, 1, 1]): Mesh {
    m.position.set(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0);
    m.rotation.set(rot[0] ?? 0, rot[1] ?? 0, rot[2] ?? 0);
    m.scaling.set(scale[0] ?? 1, scale[1] ?? 1, scale[2] ?? 1);
    return m;
  }

  box(o: Owner, mat: MatKind, hex: string, size: readonly number[], p: readonly number[], rot?: readonly number[], boost = 1): Mesh {
    const m = MeshBuilder.CreateBox('b', { width: size[0], height: size[1], depth: size[2] }, this.scene);
    return this.put(this.at(m, p, rot), o, mat, hex, boost);
  }

  ball(o: Owner, mat: MatKind, hex: string, d: number, p: readonly number[], scale?: readonly number[], slice = 1, rot?: readonly number[], boost = 1): Mesh {
    const m = MeshBuilder.CreateSphere('s', { diameter: d, segments: Math.max(4, this.seg >> 1), slice, sideOrientation: slice < 1 ? Mesh.DOUBLESIDE : Mesh.FRONTSIDE }, this.scene);
    return this.put(this.at(m, p, rot, scale), o, mat, hex, boost);
  }

  cyl(o: Owner, mat: MatKind, hex: string, h: number, dTop: number, dBot: number, p: readonly number[], rot?: readonly number[], tess = this.seg, boost = 1): Mesh {
    const m = MeshBuilder.CreateCylinder('c', { height: h, diameterTop: dTop, diameterBottom: dBot, tessellation: tess }, this.scene);
    return this.put(this.at(m, p, rot), o, mat, hex, boost);
  }

  capsule(o: Owner, mat: MatKind, hex: string, h: number, r: number, p: readonly number[], rot?: readonly number[], scale?: readonly number[]): Mesh {
    const m = MeshBuilder.CreateCapsule('k', { height: h, radius: r, tessellation: this.seg, capSubdivisions: Math.max(2, this.seg >> 2) }, this.scene);
    return this.put(this.at(m, p, rot, scale), o, mat, hex, 1);
  }

  /** Faixa em V acompanhando a curva do tronco, sem pontas flutuando sobre a roupa. */
  chevron(o: Owner, hex: string, radius: number, tipY: number): void {
    const lower: Vector3[] = [], upper: Vector3[] = [];
    for (let i = -4; i <= 4; i++) {
      const a = i * Math.PI / 9;
      const x = radius * Math.sin(a), z = radius * Math.cos(a), y = tipY + 0.15 * Math.abs(Math.sin(a));
      lower.push(new Vector3(x, y, z));
      upper.push(new Vector3(x, y + 0.09, z));
    }
    const band = MeshBuilder.CreateRibbon('v', { pathArray: [lower, upper], sideOrientation: Mesh.DOUBLESIDE }, this.scene);
    this.put(band, o, 'matte', hex, 1);
  }

  ring(o: Owner, mat: MatKind, hex: string, d: number, thick: number, p: readonly number[], rot?: readonly number[], boost = 1): Mesh {
    const m = MeshBuilder.CreateTorus('t', { diameter: d, thickness: thick, tessellation: this.seg * 2 }, this.scene);
    return this.put(this.at(m, p, rot), o, mat, hex, boost);
  }
}

const HALF_PI = Math.PI / 2;

function hair(k: Kit, style: HairStyle, hex: string): void {
  const o: Owner = { part: 'head' };
  const R = RIG.headR;
  // Careca: sem touca nenhuma (a cabeca mostra a pele).
  if (style === 'bald') return;
  if (style === 'robot') {
    // Cabeca de robo (o proprio bot): tampa de metal, parafusos nas orelhas e antena com luz. O rosto de vinil fica a mostra.
    k.box(o, 'metal', hex, [1.0, 0.16, 0.92], [0, 0.5, -0.04]);
    for (const sg of [-1, 1]) k.cyl(o, 'metal', hex, 0.16, 0.24, 0.24, [sg * (R + 0.06), 0.02, 0], [0, 0, HALF_PI]);
    k.cyl(o, 'metal', hex, 0.36, 0.035, 0.035, [0, 0.74, -0.04]);
    k.ball(o, 'glow', '#ff5c5c', 0.13, [0, 0.94, -0.04], undefined, 1, undefined, 1.4);
    return;
  }
  // Touca de cabelo: elipsoide deslocado para cima e para tras (nao cobre olho nem boca).
  const flat = style === 'buzz' || style === 'receding' ? 0.5 : 0.62;
  // Entradas: a touca recua para tras e mostra a testa.
  const back = style === 'receding' ? -0.16 : -0.05;
  k.ball(o, 'matte', hex, R * 2.08, [0, 0.24, back], [1, flat, 1]);
  if (style === 'bun') k.ball(o, 'matte', hex, 0.36, [0, 0.5, -0.32]);
  if (style === 'spiky') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.cyl(o, 'matte', hex, 0.32, 0, 0.18, [0.28 * Math.sin(a), 0.5, 0.28 * Math.cos(a) - 0.05], [0.5 * Math.cos(a), 0, -0.5 * Math.sin(a)], 6);
    }
  }
  if (style === 'swoop') k.ball(o, 'matte', hex, 0.5, [0.16, 0.38, 0.28], [1.4, 0.5, 0.8], 1, [0, 0, -0.35]);
  if (style === 'curly-bob') {
    // Cachos ate o ombro: cachos no alto, dos lados e atras, descendo ate a altura do queixo.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      k.ball(o, 'matte', hex, 0.3, [0.42 * Math.sin(a), 0.36 + 0.06 * Math.cos(a * 2), 0.42 * Math.cos(a) - 0.1]);
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.45 + (i / 8) * 1.1);
      for (const y of [-0.08, -0.36]) k.ball(o, 'matte', hex, 0.32, [0.52 * Math.sin(a), y, 0.5 * Math.cos(a) - 0.06]);
    }
  }
  if (style === 'long-curls') {
    // Cachos longos: cachos no alto e cascata dos lados e atras ate abaixo do ombro.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      k.ball(o, 'matte', hex, 0.3, [0.42 * Math.sin(a), 0.36 + 0.06 * Math.cos(a * 2), 0.42 * Math.cos(a) - 0.1]);
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.45 + (i / 8) * 1.1);
      for (const y of [-0.08, -0.36, -0.64, -0.92]) k.ball(o, 'matte', hex, 0.32, [0.54 * Math.sin(a), y, 0.5 * Math.cos(a) - 0.08]);
    }
  }
  if (style === 'curly') {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      k.ball(o, 'matte', hex, 0.3, [0.42 * Math.sin(a), 0.36 + 0.06 * Math.cos(a * 2), 0.42 * Math.cos(a) - 0.1]);
    }
  }
  if (style === 'afro') {
    // Cabelo volumoso: bola grande atras e em cima, com cachos em volta (nao desce na frente dos olhos).
    k.ball(o, 'matte', hex, R * 2.5, [0, 0.3, -0.12], [1.1, 0.85, 1]);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      k.ball(o, 'matte', hex, 0.34, [0.62 * Math.sin(a), 0.42 + 0.08 * Math.cos(a * 3), 0.55 * Math.cos(a) - 0.15]);
    }
  }
  if (style === 'dreads') {
    // Dreads longos: mechas da touca descendo dos lados e atras ate abaixo do ombro.
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * (0.38 + (i / 10) * 1.24);
      k.cyl(o, 'matte', hex, 1.1, 0.11, 0.09, [0.52 * Math.sin(a), -0.35, 0.5 * Math.cos(a) - 0.04], [0.12 * Math.cos(a), 0, -0.12 * Math.sin(a)], 6);
    }
  }
  if (style === 'slick') k.ball(o, 'matte', hex, 0.42, [-0.18, 0.42, 0.22], [1.3, 0.35, 0.8], 1, [0, 0, 0.3]);
}

function face(k: Kit): void {
  const o: Owner = { part: 'head' };
  for (const s of [-1, 1]) {
    k.ball(o, 'matte', '#1a1420', 0.18, [s * 0.19, -0.02, 0.47], [1, 1.15, 0.5]);
    k.ball(o, 'glow', '#ffffff', 0.05, [s * 0.19 + 0.03, 0.03, 0.52], undefined, 1, undefined, 1.4);
  }
  for (const s of [-1, 1]) k.ball(o, 'matte', '#ff8fa0', 0.13, [s * 0.31, -0.16, 0.42], [1, 0.7, 0.4]);
  // Sorriso: meio anel virado para baixo.
  const smile = k.ring(o, 'matte', '#5a2630', 0.13, 0.025, [0, -0.19, 0.505], [HALF_PI, 0, 0]);
  smile.scaling.set(1, 1, 0.55);
}

/** Cor da barba: o campo `beard` ou, sem ele, a do cabelo. */
function beardOf(s: AvatarSpec): string {
  return s.beard ?? s.hair;
}

/** Acessorio -> primitivas. Switch exaustivo: PropId novo sem desenho quebra o tsc. */
function prop(k: Kit, id: PropId, s: AvatarSpec): void {
  const bw = s.build.width;
  const torsoZ = 0.3 * bw + 0.02;
  const H = RIG.hand;
  switch (id) {
    case 'suit': {
      const o = { prop: id, part: 'body' as const };
      k.box(o, 'matte', '#f4f1ea', [0.22, 0.34, 0.04], [0, 1.0, torsoZ]);
      k.box(o, 'matte', s.accent, [0.07, 0.3, 0.05], [0, 0.98, torsoZ + 0.02]);
      for (const sg of [-1, 1]) k.box(o, 'matte', '#2c3548', [0.1, 0.4, 0.05], [sg * 0.13, 1.0, torsoZ + 0.01], [0, 0, sg * 0.35]);
      return;
    }
    case 'kpi-aura': {
      const o = { prop: id, part: 'orbit' as const };
      k.ring(o, 'glow', s.glow, 1.5, 0.05, [0, 0.95, 0], [0.18, 0, 0], 2.2);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const h = 0.14 + 0.1 * i;
        k.box(o, 'glow', s.glow, [0.09, h, 0.09], [0.85 * Math.sin(a), 2.45 + h / 2, 0.85 * Math.cos(a)], undefined, 2.5);
      }
      return;
    }
    case 'espresso': {
      const o = { prop: id, part: 'armR' as const };
      k.cyl(o, 'matte', '#fbfbf7', 0.03, 0.26, 0.26, [H.x, H.y - 0.02, H.z + 0.1]);
      k.cyl(o, 'matte', '#fbfbf7', 0.15, 0.17, 0.13, [H.x, H.y + 0.07, H.z + 0.1]);
      k.cyl(o, 'matte', '#3b2416', 0.01, 0.15, 0.15, [H.x, H.y + 0.145, H.z + 0.1]);
      return;
    }
    case 'chevron-knit': {
      const o = { prop: id, part: 'body' as const };
      k.chevron(o, KNIT_STRIPES.cream, 0.32 * bw, 0.75);
      k.chevron(o, KNIT_STRIPES.mustard, 0.32 * bw, 0.90);
      return;
    }
    case 'headset-left':
    case 'headset-right': {
      const o = { prop: id, part: 'head' as const };
      const sg = id === 'headset-left' ? -1 : 1;
      k.ring(o, 'matte', '#2a2f3a', 1.16, 0.05, [0, 0.02, 0], [HALF_PI, sg * 0.32, 0]);
      k.cyl(o, 'matte', s.accent, 0.12, 0.26, 0.26, [sg * 0.56, -0.02, sg * 0.05], [0, 0, HALF_PI]);
      // Microfone ate a boca, ponta acesa.
      k.cyl(o, 'matte', '#2a2f3a', 0.42, 0.03, 0.03, [sg * 0.42, -0.2, 0.3], [HALF_PI - 0.25, sg * -0.7, 0]);
      k.ball(o, 'glow', s.glow, 0.07, [sg * 0.26, -0.27, 0.48], undefined, 1, undefined, 2);
      return;
    }
    case 'holo-tablet': {
      const o = { prop: id, part: 'armL' as const };
      k.box(o, 'glow', s.glow, [0.5, 0.36, 0.02], [H.x - 0.1, H.y + 0.12, H.z + 0.22], [-0.5, 0.4, 0], 1.6);
      return;
    }
    case 'thin-glasses': {
      // Armacao fina retangular: aro achatado em cada olho, ponte e hastes ate a orelha.
      const o = { prop: id, part: 'head' as const };
      for (const sg of [-1, 1]) {
        const lens = k.ring(o, 'metal', '#2a2622', 0.27, 0.022, [sg * 0.19, -0.01, 0.51], [HALF_PI, 0, 0]);
        lens.scaling.set(1.15, 1, 0.8);
        k.box(o, 'metal', '#2a2622', [0.02, 0.02, 0.42], [sg * 0.33, 0.01, 0.3], [0, sg * 0.35, 0]);
      }
      k.box(o, 'metal', '#2a2622', [0.1, 0.02, 0.02], [0, 0.0, 0.53]);
      return;
    }
    case 'goatee': {
      // Cavanhaque grisalho: queixo + bigode, acima e abaixo do sorriso.
      const o = { prop: id, part: 'head' as const };
      k.ball(o, 'matte', beardOf(s), 0.24, [0, -0.31, 0.42], [1, 0.85, 0.6]);
      k.box(o, 'matte', beardOf(s), [0.22, 0.05, 0.05], [0, -0.145, 0.5]);
      return;
    }
    case 'grey-temples': {
      // Fios grisalhos dos lados, por fora da touca de cabelo.
      const o = { prop: id, part: 'head' as const };
      for (const sg of [-1, 1]) k.ball(o, 'matte', '#9a958f', 0.3, [sg * 0.5, 0.12, 0.02], [0.4, 0.7, 0.8]);
      return;
    }
    case 'hoodie': {
      // Moletom: capuz em volta do pescoco, cordoes claros e bolso canguru.
      const o = { prop: id, part: 'body' as const };
      k.ring(o, 'matte', s.top, 0.62, 0.16, [0, 1.24, -0.04], [0.2, 0, 0]);
      for (const sg of [-1, 1]) k.cyl(o, 'matte', '#f4efe6', 0.22, 0.025, 0.025, [sg * 0.07, 1.06, torsoZ]);
      k.box(o, 'matte', '#b5821f', [0.34, 0.14, 0.04], [0, 0.72, torsoZ - 0.01]);
      return;
    }
    case 'plaid-shirt': {
      // Xadrez vinho no lado da camisa que o meio blazer nao cobre.
      const o = { prop: id, part: 'body' as const };
      const r = 0.31 * bw;
      for (const x of [0.06, 0.15, 0.24]) k.box(o, 'matte', '#7a2234', [0.035, 0.6, 0.02], [x, 0.88, Math.sqrt(r * r - x * x) + 0.01]);
      for (const y of [0.7, 0.88, 1.06]) k.box(o, 'matte', '#7a2234', [0.24, 0.035, 0.02], [0.15, y, Math.sqrt(r * r - 0.0225) + 0.02], [0, 0.45, 0]);
      return;
    }
    case 'wired-earbuds': {
      // Fone com fio: 2 fones nas orelhas e o fio descendo ate o peito.
      const o = { prop: id, part: 'head' as const };
      for (const sg of [-1, 1]) k.ball(o, 'matte', '#1b1b1f', 0.13, [sg * 0.56, -0.04, 0.06]);
      k.cyl(o, 'matte', '#1b1b1f', 0.55, 0.02, 0.02, [0.42, -0.42, 0.14], [0.3, 0, 0.5]);
      return;
    }
    case 'stubble': {
      // Barba por fazer: casca rente ao queixo, atras do sorriso.
      const o = { prop: id, part: 'head' as const };
      k.ball(o, 'matte', '#a08064', 0.62, [0, -0.27, 0.15], [1.25, 0.6, 1]);
      return;
    }
    case 'thick-glasses': {
      // Armacao preta grossa: aro largo em cada olho, ponte e hastes.
      const o = { prop: id, part: 'head' as const };
      for (const sg of [-1, 1]) {
        const lens = k.ring(o, 'matte', '#111111', 0.3, 0.055, [sg * 0.19, -0.01, 0.51], [HALF_PI, 0, 0]);
        lens.scaling.set(1.15, 1, 0.85);
        k.box(o, 'matte', '#111111', [0.04, 0.04, 0.42], [sg * 0.34, 0.01, 0.3], [0, sg * 0.35, 0]);
      }
      k.box(o, 'matte', '#111111', [0.12, 0.04, 0.04], [0, 0.0, 0.53]);
      return;
    }
    case 'round-glasses': {
      const o = { prop: id, part: 'head' as const };
      for (const sg of [-1, 1]) {
        k.ring(o, 'metal', '#2a2622', 0.27, 0.025, [sg * 0.19, -0.01, 0.51], [HALF_PI, 0, 0]);
        k.box(o, 'metal', '#2a2622', [0.02, 0.02, 0.42], [sg * 0.33, 0.01, 0.3], [0, sg * 0.35, 0]);
      }
      k.box(o, 'metal', '#2a2622', [0.1, 0.02, 0.02], [0, 0.0, 0.53]);
      return;
    }
    case 'short-beard':
    case 'full-beard': {
      // Barba: casca no queixo (curta rente, cheia mais funda), atras do sorriso, e bigode por cima dele.
      const o = { prop: id, part: 'head' as const };
      const c = beardOf(s);
      if (id === 'short-beard') k.ball(o, 'matte', c, 0.66, [0, -0.28, 0.14], [1.25, 0.62, 1]);
      else k.ball(o, 'matte', c, 0.8, [0, -0.33, 0.12], [1.25, 0.85, 1]);
      k.box(o, 'matte', c, [0.22, 0.05, 0.05], [0, -0.145, 0.5]);
      return;
    }
    case 'mustache': {
      const o = { prop: id, part: 'head' as const };
      k.box(o, 'matte', beardOf(s), [0.24, 0.055, 0.05], [0, -0.145, 0.5]);
      return;
    }
    case 'grey-flecks': {
      // Fios grisalhos na barba curta: pontos claros na superficie da casca (mesmo elipsoide de short-beard).
      const o = { prop: id, part: 'head' as const };
      for (const [x, y] of [[-0.2, -0.33], [-0.08, -0.4], [0.06, -0.42], [0.18, -0.35], [0.28, -0.3], [-0.29, -0.29]] as const) {
        const q = 1 - (x / 0.41) ** 2 - ((y + 0.28) / 0.205) ** 2;
        k.ball(o, 'matte', '#d4cfc8', 0.05, [x, y, 0.14 + 0.33 * Math.sqrt(Math.max(0, q)) + 0.01]);
      }
      return;
    }
    case 'earring': {
      const o = { prop: id, part: 'head' as const };
      k.ring(o, 'metal', '#e6c35a', 0.09, 0.022, [0.58, -0.17, 0.02], [0, 0, HALF_PI]);
      return;
    }
    case 'muscles': {
      // Peitoral marcado na frente do tronco (os bracos ficam mais grossos em buildAvatar).
      const o = { prop: id, part: 'body' as const };
      for (const sg of [-1, 1]) k.ball(o, 'matte', s.top, 0.32, [sg * 0.14, 1.0, torsoZ - 0.08], [1.1, 0.75, 0.6]);
      return;
    }
    case 'shirt-collar': {
      const o = { prop: id, part: 'body' as const };
      for (const sg of [-1, 1]) k.box(o, 'matte', '#fbfaf6', [0.14, 0.12, 0.03], [sg * 0.08, 1.2, torsoZ - 0.04], [0, 0, sg * 0.6]);
      return;
    }
    case 'retro-pc': {
      // PC bege antigo no chao, tela verde de terminal e teclado.
      const o = { prop: id, part: 'body' as const };
      k.box(o, 'matte', '#d8cfb4', [0.5, 0.42, 0.44], [0.85, 0.21, 0.1]);
      k.box(o, 'glow', '#7fe39a', [0.36, 0.26, 0.02], [0.85, 0.24, 0.33], undefined, 1.6);
      k.box(o, 'matte', '#cfc6aa', [0.5, 0.05, 0.18], [0.85, 0.025, 0.48]);
      return;
    }
    case 'drone-scout':
    case 'drone-builder':
    case 'drone-critic': {
      const o = { prop: id, part: 'orbit' as const };
      const i = id === 'drone-scout' ? 0 : id === 'drone-builder' ? 1 : 2;
      const tint = ['#c58bff', '#ff9a3c', '#5fd8ff'][i]!;
      const a = (i / 3) * Math.PI * 2;
      const p = [1.0 * Math.sin(a), 2.25 + 0.15 * i, 1.0 * Math.cos(a)];
      k.ball(o, 'metal', '#c9d2dc', 0.24, p, [1, 0.7, 1]);
      k.ring(o, 'glow', tint, 0.38, 0.03, [p[0]!, p[1]! + 0.05, p[2]!], undefined, 2.4);
      k.ball(o, 'glow', tint, 0.08, [p[0]!, p[1]!, p[2]! + 0.1], undefined, 1, undefined, 2.4);
      return;
    }
    case 'half-blazer': {
      const o = { prop: id, part: 'body' as const };
      // So o lado esquerdo do tronco (o outro lado e o capacete na cabeca).
      k.box(o, 'matte', '#2d3a5c', [0.36 * bw, 0.74, 0.66 * bw], [-0.17 * bw, 0.88, 0]);
      k.box(o, 'matte', '#22304f', [0.08, 0.38, 0.05], [-0.06, 1.02, 0.34 * bw], [0, 0, -0.3]);
      return;
    }
    case 'architect-helmet': {
      const o = { prop: id, part: 'head' as const };
      k.ball(o, 'matte', s.accent, 1.12, [0.05, 0.16, -0.02], [1, 0.9, 1], 0.5, [0, 0, -0.32]);
      k.cyl(o, 'matte', s.accent, 0.03, 0.9, 0.9, [0.2, 0.12, 0.25], [0.12, 0, -0.32]);
      k.box(o, 'glow', '#ffffff', [0.04, 0.3, 0.5], [0.3, 0.62, 0], [0, 0, -0.32], 1.2);
      return;
    }
    case 'turtleneck': {
      const o = { prop: id, part: 'body' as const };
      k.cyl(o, 'matte', '#18181c', 0.14, 0.34, 0.4, [0, 1.22, 0]);
      return;
    }
    case 'neon-ruler': {
      const o = { prop: id, part: 'armR' as const };
      const c = [H.x, H.y + 0.05, H.z + 0.1];
      k.box(o, 'glow', s.glow, [0.07, 0.9, 0.025], c, [0.5, 0, 0], 2.6);
      // Marcas da regua ao longo do eixo dela (eixo y girado 0,5 rad em x).
      for (let i = 0; i < 6; i++) {
        const t = -0.35 + i * 0.14;
        k.box(o, 'matte', '#1a1406', [0.04, 0.012, 0.03], [c[0]! + 0.02, c[1]! + t * Math.cos(0.5), c[2]! + t * Math.sin(0.5)], [0.5, 0, 0]);
      }
      return;
    }
    case 'rgb-glasses': {
      const o = { prop: id, part: 'head' as const };
      k.ring(o, 'glow', '#ff3048', 0.27, 0.045, [-0.19, -0.01, 0.5], [HALF_PI, 0, 0], 2);
      k.ring(o, 'glow', '#3060ff', 0.27, 0.045, [0.19, -0.01, 0.5], [HALF_PI, 0, 0], 2);
      k.box(o, 'glow', '#30ff70', [0.12, 0.035, 0.035], [0, 0.0, 0.52], undefined, 2);
      return;
    }
    case 'hoverboard': {
      const o = { prop: id, part: 'body' as const };
      k.capsule(o, 'matte', '#262a33', 1.3, 0.24, [0, 0.0, 0.05], [0, 0, HALF_PI], [1, 1, 0.28]);
      k.box(o, 'glow', s.glow, [1.0, 0.03, 0.3], [0, -0.06, 0.05], undefined, 2.4);
      for (const sg of [-1, 1]) k.cyl(o, 'glow', '#7af0ff', 0.04, 0.22, 0.22, [sg * 0.4, -0.09, 0.05], undefined, undefined, 2.2);
      return;
    }
    case 'silicon-armor': {
      const o = { prop: id, part: 'body' as const };
      k.box(o, 'metal', '#8a97a8', [0.62 * bw, 0.5, 0.12], [0, 0.98, 0.3 * bw]);
      for (const sg of [-1, 1]) k.ball(o, 'metal', '#9aa7b8', 0.4, [sg * (0.33 * bw + 0.05), 1.18, 0], [1, 0.7, 1]);
      for (let i = 0; i < 3; i++) k.box(o, 'glow', s.glow, [0.36 - i * 0.08, 0.03, 0.02], [0, 0.88 + i * 0.1, 0.37 * bw], undefined, 2);
      return;
    }
    case 'db-shield': {
      const o = { prop: id, part: 'armL' as const };
      k.cyl(o, 'metal', '#4a6a8a', 0.08, 0.8, 0.8, [H.x - 0.05, H.y + 0.15, H.z + 0.22], [HALF_PI, 0, 0]);
      k.ring(o, 'matte', '#f2f5f8', 0.6, 0.05, [H.x - 0.05, H.y + 0.15, H.z + 0.27], [HALF_PI, 0, 0]);
      k.ball(o, 'matte', '#f2f5f8', 0.2, [H.x - 0.05, H.y + 0.15, H.z + 0.28], [1, 1.2, 0.4]);
      return;
    }
    case 'hammer': {
      const o = { prop: id, part: 'armR' as const };
      k.cyl(o, 'matte', '#7a5230', 0.75, 0.06, 0.06, [H.x, H.y + 0.1, H.z + 0.05]);
      k.box(o, 'metal', '#b8c2cc', [0.38, 0.2, 0.2], [H.x, H.y + 0.47, H.z + 0.05]);
      return;
    }
    case 'utility-belt': {
      const o = { prop: id, part: 'body' as const };
      k.ring(o, 'matte', '#5a3e22', 0.66 * bw, 0.08, [0, RIG.waistY, 0]);
      k.box(o, 'metal', '#e0b040', [0.12, 0.09, 0.04], [0, RIG.waistY, 0.33 * bw]);
      for (const a of [-1.1, -0.55, 0.55, 2.6]) k.box(o, 'matte', '#6e5232', [0.12, 0.13, 0.08], [0.34 * bw * Math.sin(a), RIG.waistY - 0.03, 0.34 * bw * Math.cos(a)], [0, a, 0]);
      return;
    }
    case 'ui-badge': {
      const o = { prop: id, part: 'body' as const };
      k.cyl(o, 'matte', '#3a8fd0', 0.04, 0.28, 0.28, [-0.16, 1.02, torsoZ + 0.01], [HALF_PI, 0, 0], 6);
      k.cyl(o, 'glow', '#ffffff', 0.05, 0.13, 0.13, [-0.16, 1.01, torsoZ + 0.02], [HALF_PI, 0, 0], 3, 1.3);
      return;
    }
    case 'sql-badge': {
      const o = { prop: id, part: 'body' as const };
      for (let i = 0; i < 3; i++) k.cyl(o, 'glow', s.glow, 0.06, 0.2, 0.2, [0.16, 0.95 + i * 0.08, torsoZ + 0.03], [HALF_PI, 0, 0], undefined, 1.8);
      return;
    }
    case 'holo-stopwatch': {
      const o = { prop: id, part: 'armL' as const };
      const c = [H.x, H.y + 0.2, H.z + 0.2];
      k.ring(o, 'glow', s.glow, 0.36, 0.035, c, [HALF_PI, 0, 0], 2.4);
      k.box(o, 'glow', s.glow, [0.025, 0.13, 0.02], [c[0]!, c[1]! + 0.05, c[2]!], undefined, 2.4);
      k.cyl(o, 'glow', s.glow, 0.06, 0.06, 0.06, [c[0]!, c[1]! + 0.22, c[2]!], undefined, undefined, 2.4);
      return;
    }
    case 'blueprint-clipboard': {
      const o = { prop: id, part: 'armR' as const };
      const c = [H.x + 0.05, H.y + 0.15, H.z + 0.16];
      k.box(o, 'matte', '#5b4026', [0.4, 0.52, 0.03], c, [-0.25, -0.3, 0]);
      k.box(o, 'matte', '#1f5fbf', [0.34, 0.42, 0.01], [c[0]!, c[1]! - 0.02, c[2]! + 0.02], [-0.25, -0.3, 0]);
      k.box(o, 'matte', '#b8c2cc', [0.16, 0.07, 0.05], [c[0]!, c[1]! + 0.25, c[2]! + 0.01], [-0.25, -0.3, 0]);
      for (let i = 0; i < 3; i++) k.box(o, 'glow', '#cfe6ff', [0.24, 0.012, 0.01], [c[0]!, c[1]! + 0.08 - i * 0.1, c[2]! + 0.035 - i * 0.025], [-0.25, -0.3, 0], 1.3);
      return;
    }
    case 'cyber-magnifier': {
      const o = { prop: id, part: 'armR' as const };
      const c = [H.x, H.y + 0.42, H.z + 0.12];
      k.cyl(o, 'matte', '#2a2a30', 0.34, 0.06, 0.06, [H.x, H.y + 0.12, H.z + 0.12]);
      k.ring(o, 'metal', '#c7d0da', 0.42, 0.06, c, [HALF_PI, 0, 0]);
      k.cyl(o, 'glow', '#7fe3ff', 0.02, 0.36, 0.36, c, [HALF_PI, 0, 0], undefined, 1.5);
      return;
    }
    case 'reopened-stamp': {
      const o = { prop: id, part: 'armL' as const };
      k.ball(o, 'matte', '#2a2a30', 0.16, [H.x, H.y + 0.24, H.z + 0.12]);
      k.cyl(o, 'matte', '#2a2a30', 0.18, 0.07, 0.07, [H.x, H.y + 0.1, H.z + 0.12]);
      k.box(o, 'matte', '#d92b2b', [0.34, 0.1, 0.22], [H.x, H.y - 0.02, H.z + 0.12]);
      k.box(o, 'glow', s.glow, [0.3, 0.02, 0.18], [H.x, H.y - 0.08, H.z + 0.12], undefined, 2);
      return;
    }
    case 'cap': {
      // Bone escuro: copa sobre a cabeca e aba para a frente.
      const o = { prop: id, part: 'head' as const };
      k.ball(o, 'matte', '#22252b', 1.12, [0, 0.14, -0.02], [1, 0.8, 1], 0.5);
      k.box(o, 'matte', '#22252b', [0.7, 0.04, 0.42], [0, 0.18, 0.62], [-0.12, 0, 0]);
      return;
    }
    case 'pendant': {
      // Cordao fino no pescoco com um pingente pequeno no peito.
      const o = { prop: id, part: 'body' as const };
      k.ring(o, 'metal', '#c9ccd2', 0.5, 0.015, [0, 1.16, 0.08], [0.35, 0, 0]);
      k.ball(o, 'metal', '#c9ccd2', 0.07, [0, 1.0, torsoZ + 0.01]);
      return;
    }
    case 'cable-reel': {
      // Rolo de cabo de rede na mao direita.
      const o = { prop: id, part: 'armR' as const };
      for (let i = 0; i < 3; i++) k.ring(o, 'matte', '#2f7fd0', 0.36 - i * 0.04, 0.03, [H.x + 0.02 * i, H.y - 0.02 * i, H.z + 0.12], [HALF_PI, 0, 0.2]);
      k.cyl(o, 'matte', '#2f7fd0', 0.4, 0.03, 0.03, [H.x + 0.1, H.y - 0.25, H.z + 0.12], [0, 0, 0.3]);
      return;
    }
    case 'sunglasses': {
      // Oculos escuros: lentes pretas cobrindo os olhos, ponte e hastes.
      const o = { prop: id, part: 'head' as const };
      for (const sg of [-1, 1]) {
        k.ball(o, 'matte', '#101014', 0.26, [sg * 0.19, -0.01, 0.5], [1.15, 0.85, 0.3]);
        k.box(o, 'matte', '#101014', [0.025, 0.025, 0.42], [sg * 0.34, 0.01, 0.3], [0, sg * 0.35, 0]);
      }
      k.box(o, 'matte', '#101014', [0.1, 0.025, 0.025], [0, 0.02, 0.54]);
      return;
    }
    case 'red-lipstick': {
      // Batom vermelho por cima do sorriso.
      const o = { prop: id, part: 'head' as const };
      k.ball(o, 'matte', '#d0182a', 0.15, [0, -0.2, 0.5], [1, 0.45, 0.4]);
      return;
    }
    case 'gold-necklaces': {
      // Dois colares dourados no pescoco.
      const o = { prop: id, part: 'body' as const };
      k.ring(o, 'metal', '#e6c35a', 0.5, 0.025, [0, 1.17, 0.08], [0.35, 0, 0]);
      k.ring(o, 'metal', '#e6c35a', 0.58, 0.025, [0, 1.1, 0.1], [0.45, 0, 0]);
      return;
    }
    case 'gold-rings': {
      // Aneis dourados na mao esquerda.
      const o = { prop: id, part: 'armL' as const };
      for (const dx of [-0.04, 0.04]) k.ring(o, 'metal', '#e6c35a', 0.09, 0.025, [H.x + dx, H.y - 0.06, H.z * 0.3 + 0.07], [HALF_PI, 0, 0]);
      return;
    }
    case 'solution-diagram': {
      // Diagrama de solucao holografico na mao direita: 3 caixas ligadas por tracos de luz.
      const o = { prop: id, part: 'armR' as const };
      const c = [H.x, H.y + 0.32, H.z + 0.18];
      for (const [dx, dy] of [[-0.15, 0.12], [0.15, 0.12], [0, -0.12]] as const) {
        k.box(o, 'glow', s.glow, [0.13, 0.09, 0.02], [c[0]! + dx, c[1]! + dy, c[2]!], undefined, 2);
      }
      k.box(o, 'glow', s.glow, [0.17, 0.014, 0.014], [c[0]!, c[1]! + 0.12, c[2]!], undefined, 1.6);
      for (const sg of [-1, 1]) k.box(o, 'glow', s.glow, [0.014, 0.2, 0.014], [c[0]! + sg * 0.075, c[1]!, c[2]!], [0, 0, sg * 0.6], 1.6);
      return;
    }
    case 'req-scroll': {
      // Lista de requisitos: rolo de papel na mao esquerda, folha desenrolada quase ate o chao, linhas na cor dela.
      const o = { prop: id, part: 'armL' as const };
      const c = [H.x, H.y + 0.05, H.z + 0.16];
      k.cyl(o, 'matte', '#f4efe2', 0.36, 0.1, 0.1, c, [0, 0, HALF_PI]);
      k.box(o, 'matte', '#fbf8ef', [0.3, 0.6, 0.012], [c[0]!, c[1]! - 0.33, c[2]! + 0.02]);
      for (let i = 0; i < 5; i++) k.box(o, 'matte', s.accent, [0.2 - (i % 2) * 0.06, 0.018, 0.006], [c[0]! - (i % 2) * 0.03, c[1]! - 0.12 - i * 0.1, c[2]! + 0.03]);
      return;
    }
    case 'headset': {
      // Headset de atendimento: arco sobre a cabeca, conchas nas orelhas e microfone na frente da boca (cor dela).
      const o = { prop: id, part: 'head' as const };
      const R = RIG.headR;
      k.box(o, 'matte', '#2a2d34', [1.08, 0.06, 0.12], [0, 0.6, -0.02]);
      for (const sg of [-1, 1]) {
        k.box(o, 'matte', '#2a2d34', [0.06, 0.6, 0.1], [sg * (R + 0.04), 0.3, -0.02]);
        k.cyl(o, 'matte', '#2a2d34', 0.12, 0.3, 0.3, [sg * (R + 0.06), 0, 0], [0, 0, HALF_PI]);
      }
      k.box(o, 'matte', '#2a2d34', [0.035, 0.035, 0.68], [-0.4, -0.12, 0.25], [0.37, 0.66, 0]);
      k.ball(o, 'matte', s.accent, 0.11, [-0.2, -0.25, 0.5]);
      return;
    }
    case 'support-ticket': {
      // Chamado impresso na mao direita: cartao branco, faixa na cor dela e o visto de resolvido.
      const o = { prop: id, part: 'armR' as const };
      const c = [H.x, H.y - 0.02, H.z + 0.2];
      k.box(o, 'matte', '#ffffff', [0.3, 0.4, 0.025], c);
      k.box(o, 'matte', s.accent, [0.3, 0.07, 0.03], [c[0]!, c[1]! + 0.165, c[2]!]);
      k.box(o, 'matte', s.accent, [0.06, 0.16, 0.03], [c[0]! - 0.05, c[1]! - 0.06, c[2]! + 0.005], [0, 0, 0.7]);
      k.box(o, 'matte', s.accent, [0.06, 0.26, 0.03], [c[0]! + 0.04, c[1]! - 0.02, c[2]! + 0.005], [0, 0, -0.6]);
      return;
    }
    case 'chest-panel': {
      // Painel no peito com 3 LEDs na cor dele.
      const o = { prop: id, part: 'body' as const };
      k.box(o, 'metal', '#2a2f3a', [0.5, 0.3, 0.03], [0, 0.95, torsoZ + 0.01]);
      for (let i = 0; i < 3; i++) k.ball(o, 'glow', s.accent, 0.08, [-0.14 + i * 0.14, 0.95, torsoZ + 0.04]);
      return;
    }
    case 'typing-bubble': {
      // Balao holografico de "digitando" ao lado da cabeca: o bot sempre tem uma resposta a caminho.
      const o = { prop: id, part: 'head' as const };
      k.box(o, 'glow', s.glow, [0.56, 0.34, 0.03], [0.88, 0.55, 0.1]);
      k.box(o, 'glow', s.glow, [0.12, 0.12, 0.03], [0.68, 0.36, 0.1], [0, 0, 0.785]);
      for (let i = 0; i < 3; i++) k.ball(o, 'matte', '#1a1420', 0.08, [0.75 + i * 0.13, 0.55, 0.13]);
      return;
    }
    case 'folder-stack': {
      // Pilha de pastas no braco esquerdo: tres pastas pardas, cada uma com a etiqueta na cor dela.
      const o = { prop: id, part: 'armL' as const };
      const c = [H.x, H.y + 0.02, H.z + 0.22];
      for (let i = 0; i < 3; i++) {
        const y = c[1]! + i * 0.085;
        k.box(o, 'matte', i === 1 ? '#d9b26a' : '#e8c27a', [0.42, 0.08, 0.32], [c[0]!, y, c[2]!], [0, 0, (i - 1) * 0.08]);
        k.box(o, 'matte', s.accent, [0.1, 0.03, 0.06], [c[0]! + 0.12, y + 0.045, c[2]! + 0.1]);
      }
      return;
    }
    case 'calculator': {
      // Calculadora na mao direita: corpo grafite, visor na cor dele e teclas claras.
      const o = { prop: id, part: 'armR' as const };
      const c = [H.x, H.y + 0.02, H.z + 0.2];
      k.box(o, 'matte', '#33363d', [0.3, 0.4, 0.05], c);
      k.box(o, 'glow', s.accent, [0.24, 0.08, 0.02], [c[0]!, c[1]! + 0.12, c[2]! + 0.03]);
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) k.box(o, 'matte', '#e6e8ec', [0.06, 0.05, 0.02], [c[0]! - 0.08 + j * 0.08, c[1]! - 0.01 - i * 0.07, c[2]! + 0.03]);
      }
      return;
    }
    case 'ear-pencil': {
      // Lapis amarelo deitado sobre a orelha direita: borracha rosa atras, ponta de grafite na frente.
      const o = { prop: id, part: 'head' as const };
      const x = RIG.headR + 0.03;
      k.cyl(o, 'matte', '#f2c230', 0.5, 0.06, 0.06, [x, 0.14, 0], [HALF_PI, 0, 0]);
      k.ball(o, 'matte', '#f48fb1', 0.07, [x, 0.14, -0.27]);
      k.cyl(o, 'matte', '#3a3a3a', 0.1, 0, 0.06, [x, 0.14, 0.3], [HALF_PI, 0, 0]);
      return;
    }
    case 'ledger-book': {
      // Livro-razao na mao esquerda: capa na cor dela, miolo creme e a fita vermelha do marcador.
      const o = { prop: id, part: 'armL' as const };
      const c = [H.x, H.y + 0.05, H.z + 0.2];
      k.box(o, 'matte', s.accent, [0.36, 0.46, 0.12], c);
      k.box(o, 'matte', '#f6efd8', [0.33, 0.42, 0.09], [c[0]! + 0.02, c[1]!, c[2]!]);
      k.box(o, 'matte', '#c62828', [0.04, 0.2, 0.02], [c[0]! - 0.06, c[1]! - 0.3, c[2]! + 0.04]);
      return;
    }
    case 'barcode-slip': {
      // Boleto na mao esquerda: papel branco deitado, faixa na cor dele e o codigo de barras.
      const o = { prop: id, part: 'armL' as const };
      const c = [H.x, H.y + 0.04, H.z + 0.2];
      k.box(o, 'matte', '#ffffff', [0.5, 0.28, 0.02], c);
      k.box(o, 'matte', s.accent, [0.5, 0.06, 0.025], [c[0]!, c[1]! + 0.11, c[2]!]);
      for (let i = 0; i < 9; i++) k.box(o, 'matte', '#111111', [i % 3 === 0 ? 0.03 : 0.015, 0.12, 0.025], [c[0]! - 0.2 + i * 0.05, c[1]! - 0.04, c[2]! + 0.005]);
      return;
    }
    case 'law-code': {
      // Codigo de leis grosso na mao esquerda: capa na cor dela, miolo creme e as faixas douradas da lombada.
      const o = { prop: id, part: 'armL' as const };
      const c = [H.x, H.y + 0.06, H.z + 0.2];
      k.box(o, 'matte', s.accent, [0.34, 0.46, 0.2], c);
      k.box(o, 'matte', '#f6efd8', [0.31, 0.42, 0.17], [c[0]! + 0.02, c[1]!, c[2]!]);
      for (const dy of [-0.14, 0.14]) k.box(o, 'metal', '#e6c35a', [0.35, 0.03, 0.21], [c[0]!, c[1]! + dy, c[2]!]);
      return;
    }
    case 'scales-pin': {
      // Broche de balanca no peito: haste, travessa e os dois pratos dourados virados para a frente.
      const o = { prop: id, part: 'body' as const };
      const x = -0.16, y = 1.0, z = torsoZ + 0.01;
      k.box(o, 'metal', '#e6c35a', [0.015, 0.12, 0.015], [x, y, z]);
      k.box(o, 'metal', '#e6c35a', [0.14, 0.012, 0.015], [x, y + 0.05, z]);
      for (const sg of [-1, 1]) k.cyl(o, 'metal', '#e6c35a', 0.01, 0.05, 0.05, [x + sg * 0.065, y + 0.01, z], [HALF_PI, 0, 0]);
      return;
    }
    case 'id-lanyard': {
      // Cracha no cordao: cordao na cor dela no pescoco, cartao branco no peito com faixa e foto.
      const o = { prop: id, part: 'body' as const };
      k.ring(o, 'matte', s.accent, 0.5, 0.02, [0, 1.16, 0.08], [0.35, 0, 0]);
      k.box(o, 'matte', '#ffffff', [0.18, 0.24, 0.02], [0, 0.88, torsoZ + 0.01]);
      k.box(o, 'matte', s.accent, [0.18, 0.05, 0.025], [0, 0.98, torsoZ + 0.012]);
      k.box(o, 'matte', '#90a4ae', [0.07, 0.08, 0.025], [-0.04, 0.88, torsoZ + 0.012]);
      return;
    }
    case 'survey-board': {
      // Prancheta da pesquisa de clima na mao direita: papel branco, prendedor e as 3 carinhas (verde, amarela e a cor dela).
      const o = { prop: id, part: 'armR' as const };
      const c = [H.x, H.y + 0.02, H.z + 0.2];
      k.box(o, 'matte', '#8d6e4a', [0.32, 0.44, 0.025], c);
      k.box(o, 'matte', '#ffffff', [0.27, 0.36, 0.03], [c[0]!, c[1]! - 0.02, c[2]!]);
      k.box(o, 'metal', '#c9ccd2', [0.1, 0.04, 0.035], [c[0]!, c[1]! + 0.2, c[2]!]);
      ['#43a047', '#fdd835', s.accent].forEach((hex, i) => k.ball(o, 'matte', hex, 0.07, [c[0]! - 0.07, c[1]! + 0.09 - i * 0.1, c[2]! + 0.02], [1, 1, 0.4]));
      return;
    }
    case 'necktie': {
      // Gravata na cor dele: no no pescoco, lamina comprida pelo peito e uma listra na cor do brilho.
      const o = { prop: id, part: 'body' as const };
      k.box(o, 'matte', s.accent, [0.11, 0.08, 0.05], [0, 1.15, torsoZ + 0.01]);
      k.box(o, 'matte', s.accent, [0.13, 0.4, 0.04], [0, 0.9, torsoZ + 0.01]);
      k.box(o, 'matte', s.glow, [0.135, 0.03, 0.045], [0, 0.97, torsoZ + 0.012]);
      return;
    }
    case 'smartphone': {
      // Celular na mao direita: corpo preto e a tela acesa na cor do brilho dele.
      const o = { prop: id, part: 'armR' as const };
      const c = [H.x, H.y + 0.04, H.z + 0.16];
      k.box(o, 'matte', '#15171c', [0.14, 0.26, 0.03], c);
      k.box(o, 'glow', s.glow, [0.12, 0.21, 0.01], [c[0]!, c[1]!, c[2]! + 0.02], undefined, 1.3);
      return;
    }
    case 'sample-case': {
      // Mala de amostras de couro na mao esquerda: corpo na cor dele, alca escura em cima e dois fechos dourados.
      const o = { prop: id, part: 'armL' as const };
      const c = [H.x, H.y - 0.26, H.z];
      k.box(o, 'matte', s.accent, [0.16, 0.36, 0.52], c);
      k.box(o, 'matte', '#3e2723', [0.05, 0.06, 0.2], [c[0]!, c[1]! + 0.21, c[2]!]);
      for (const dz of [-0.16, 0.16]) k.box(o, 'metal', '#e6c35a', [0.17, 0.05, 0.05], [c[0]!, c[1]! + 0.12, c[2]! + dz]);
      return;
    }
    default: {
      const never: never = id;
      return never;
    }
  }
}

/** Monta o boneco `id`. `segments` = detalhe das curvas (16 alto, 8 baixo). */
export function buildAvatar(scene: Scene, id: CharacterId, mats: AvatarMaterials, segments = 16): BuiltAvatar {
  const s = AVATARS[id];
  const k = new Kit(scene, segments);
  const bw = s.build.width, bh = s.build.height;
  const body: Owner = { part: 'body' };

  // Pernas e sapatos.
  for (const sg of [-1, 1]) {
    k.capsule(body, 'matte', s.bottom, 0.56, 0.13, [sg * 0.15, 0.3, 0]);
    k.box(body, 'matte', '#20202a', [0.2, 0.1, 0.3], [sg * 0.15, 0.05, 0.05]);
  }
  // Tronco: cilindro arredondado (largura e altura do personagem).
  const torsoH = 0.7 * bh;
  k.capsule(body, 'matte', s.top, torsoH + 0.2, 0.31 * bw, [0, RIG.waistY + torsoH / 2, 0]);
  // Cabeca grande (chibi).
  const head: Owner = { part: 'head' };
  k.ball(head, 'matte', s.skin, RIG.headR * 2, [0, 0, 0]);
  for (const sg of [-1, 1]) k.ball(head, 'matte', s.skin, 0.16, [sg * RIG.headR, -0.03, 0], [0.5, 1, 1]);
  hair(k, s.hairStyle, s.hair);
  face(k);
  // Bracos (giram no ombro) com mao.
  // Musculoso: bracos mais grossos.
  const armR = s.props.includes('muscles') ? 0.16 : 0.1;
  for (const part of ['armL', 'armR'] as const) {
    const o: Owner = { part };
    k.capsule(o, 'matte', s.top, 0.48, armR, [0, -0.22, 0]);
    k.ball(o, 'matte', s.skin, 0.2, [RIG.hand.x, RIG.hand.y, RIG.hand.z * 0.3]);
  }
  for (const p of s.props) prop(k, p, s);

  // Nos: raiz (fica no chao, ao lado do pedestal) > corpo (pula) > cabeca, bracos, orbita.
  const root = new TransformNode(`avatar:${id}`, scene);
  const mk = (name: PartId, parent: TransformNode, pos: Vector3) => {
    const n = new TransformNode(`${id}:${name}`, scene);
    n.parent = parent;
    n.position.copyFrom(pos);
    return n;
  };
  const lift = s.props.includes('hoverboard') ? 0.22 : 0;
  const bodyNode = mk('body', root, new Vector3(0, lift, 0));
  const shoulderX = 0.31 * bw + 0.1;
  const parts: Record<PartId, TransformNode> = {
    body: bodyNode,
    head: mk('head', bodyNode, new Vector3(0, RIG.headY + (bh - 1) * 0.7, 0)),
    armL: mk('armL', bodyNode, new Vector3(-shoulderX, RIG.shoulderY + (bh - 1) * 0.7, 0)),
    armR: mk('armR', bodyNode, new Vector3(shoulderX, RIG.shoulderY + (bh - 1) * 0.7, 0)),
    orbit: mk('orbit', bodyNode, Vector3.Zero()),
  };

  const meshes: Mesh[] = [];
  const props = new Map<PropId, Mesh[]>();
  for (const [key, b] of k.buckets) {
    const merged = Mesh.MergeMeshes(b.list, true, true);
    if (!merged) throw new Error(`avatar ${id}: falhou ao juntar ${key}`);
    merged.name = `${id}:${key}`;
    merged.material = mats[b.mat];
    merged.parent = parts[b.owner.part];
    merged.isPickable = false;
    merged.receiveShadows = b.mat !== 'glow';
    meshes.push(merged);
    if ('prop' in b.owner) {
      const list = props.get(b.owner.prop) ?? [];
      list.push(merged);
      props.set(b.owner.prop, list);
    }
  }
  return { id, root, parts, meshes, props };
}
