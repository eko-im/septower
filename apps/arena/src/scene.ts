// Cena Babylon: so desenha snapshots do servidor. Nada aqui muda estado de jogo.
import {
  AbstractEngine, Color3, Color4, CascadedShadowGenerator, DefaultRenderingPipeline, DirectionalLight, DynamicTexture,
  Engine, FreeCamera, HemisphericLight, ImageProcessingConfiguration, Matrix, Mesh, MeshBuilder, ParticleSystem,
  PBRMaterial, Quaternion, ReflectionProbe, Scene, SceneInstrumentation, ShadowGenerator, StandardMaterial, Texture,
  Vector3, WebGPUEngine,
} from '@babylonjs/core';
import type { BodyShape, BodySnapshot, GameEventType, MatchSnapshot } from '@septower/shared/view';
import { arcLayout, frameCamera, type SeatPlace, type StageFrame } from './layout.js';
import { SnapshotBuffer } from './interp.js';
import { InstanceBatch, collectStress, collectTints, fillInstances, indexBodies } from './instances.js';
import { PlacementGhost } from './placement.js';
import { CHARACTER_COLOR, THEMES, type ThemeLook, type Tint } from './look.js';
import { CueTracker } from './cues.js';
import { react, wasHardDrop, wonNow, type JuiceSink } from './juice.js';
import { PHYSICS, type ThemeId } from './shared.js';
// shortcut: caminho relativo como em ./shared.js; trocar por '@septower/avatars/crew' se a arena declarar a dependencia.
import { AvatarCrew } from '../../../packages/avatars/src/crew.js';

export type EngineKind = 'webgpu' | 'webgl2';
export type Quality = 'high' | 'low';

/** WebGPU quando existe; senao WebGL2. `?engine=webgl` forca WebGL2. */
export async function createEngine(canvas: HTMLCanvasElement, force?: string | null): Promise<{ engine: AbstractEngine; kind: EngineKind }> {
  if (force !== 'webgl') {
    try {
      if (await WebGPUEngine.IsSupportedAsync) {
        const e = new WebGPUEngine(canvas, { antialias: true, stencil: true });
        await e.initAsync();
        return { engine: e, kind: 'webgpu' };
      }
    } catch (err) {
      console.warn('WebGPU falhou, usando WebGL2:', err);
    }
  }
  return { engine: new Engine(canvas, true, { stencil: true, powerPreference: 'high-performance' }), kind: 'webgl2' };
}

const c3 = (v: readonly [number, number, number]) => new Color3(v[0], v[1], v[2]);

/** Ruido de valor com hash fixo (sem Math.random). */
function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
}

function grainTexture(scene: Scene, kind: 'stone' | 'wood' | 'rack' | 'none'): Texture | null {
  if (kind === 'none') return null;
  const size = 128;
  const tex = new DynamicTexture(`grain-${kind}`, size, scene, true);
  const ctx = tex.getContext();
  const img = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v: number;
      if (kind === 'stone') v = 0.7 + 0.3 * (hash(x >> 2, y >> 2) * 0.6 + hash(x, y) * 0.4);
      else if (kind === 'wood') v = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(y * 0.35 + 6 * hash(0, y >> 3) + x * 0.02));
      else v = (x % 32 < 2 || y % 16 < 1 ? 0.45 : 0.95) - 0.08 * hash(x, y);
      // Borda escura: cada cubo le como bloco mesmo de longe.
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y) < 6 ? 0.55 : 1;
      const c = Math.round(255 * v * edge);
      const o = (y * size + x) * 4;
      img.data[o] = c; img.data[o + 1] = c; img.data[o + 2] = c; img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  tex.update();
  return tex;
}

export interface SeatScreen {
  x: number;
  y: number;
  visible: boolean;
}

export class Arena {
  readonly scene: Scene;
  readonly camera: FreeCamera;
  readonly buffer = new SnapshotBuffer();
  readonly shapes = new Map<number, BodyShape>();
  readonly instrumentation: SceneInstrumentation;
  places: SeatPlace[] = [];
  /** Ponto acima de cada torre, em pixels CSS (o HUD le isto). */
  readonly seatScreen: SeatScreen[] = [];
  theme: ThemeId = 'arcane';
  goal: number | null = 12;
  cubes = 0;
  /** Quanto o raio dura (ms). Cena congelada (?freeze=1) segura o raio para o screenshot. */
  beamMs = 900;
  /** Cena congelada (?freeze=1): sem tremor de camera e sem poeira (dependem do ritmo dos quadros e do acaso). */
  still = false;
  /** Som e HUD (de fora); burst e raio a arena faz. */
  outside: Pick<JuiceSink, 'sound' | 'flash'> = { sound: () => {}, flash: () => {} };
  readonly sink: JuiceSink = {
    sound: (id) => this.outside.sound(id),
    flash: (seat, kind, by) => { if (kind === 'hit') this.avatars.flinch(seat); this.outside.flash(seat, kind, by); },
    burst: (seat, hard) => this.burst(seat, 0, this.heightOf(seat) + 0.2, 0, hard),
    beam: (from, to, who) => this.castBeam(from, to, who ? CHARACTER_COLOR[who] : '#ffffff'),
  };

  /** Bonequinhos ao lado dos pedestais (packages/avatars). */
  readonly avatars: AvatarCrew;
  private readonly batches: [InstanceBatch, InstanceBatch, InstanceBatch] = [new InstanceBatch(), new InstanceBatch(), new InstanceBatch()];
  private readonly cubeMeshes: Mesh[] = [];
  private readonly placement: PlacementGhost;
  private showPlacement = false;
  /** Buffer que cada malha usa hoje (InstanceBatch.ensure pode trocar). */
  private readonly bound: Float32Array[] = [];
  private readonly cubeMats: PBRMaterial[] = [];
  private readonly pedestals: Mesh;
  private readonly goals: Mesh;
  private readonly ground: Mesh;
  private readonly sky: Mesh;
  private readonly probe: ReflectionProbe;
  private readonly sun: DirectionalLight;
  private readonly hemi: HemisphericLight;
  private readonly pipeline: DefaultRenderingPipeline;
  private readonly bursts: ParticleSystem[] = [];
  /** Raios reaproveitados (varias magias no mesmo snapshot). */
  private readonly beams: { mesh: Mesh; until: number }[] = [];
  private readonly prevById = new Map<number, BodySnapshot>();
  private readonly prev2ById = new Map<number, BodySnapshot>();
  private readonly stress = new Set<number>();
  /** Efeitos sem flag (supremos de evento, solda, teleporte, penalidade): o HUD tambem le. */
  readonly cues = new CueTracker();
  private readonly flashAt = (id: number): number => this.cues.flash(id, performance.now());
  private readonly tints: (Tint | null)[] = [];
  private boost: [number, number, number] = [1, 1, 1];
  private lastFillTick = -1;
  private lastAlpha = -1;
  private readonly camPos = new Vector3(0, 8, 70);
  private readonly camTarget = new Vector3(0, 5, 0);
  private camReady = false;
  private shake = 0;
  private readonly tmp = new Vector3();
  private readonly tmpOut = new Vector3();
  private readonly ident = Matrix.Identity();
  private lockZ = true;

  constructor(readonly engine: AbstractEngine, readonly kind: EngineKind) {
    const scene = new Scene(engine);
    this.scene = scene;
    scene.useRightHandedSystem = true;
    scene.clearColor = new Color4(0, 0, 0, 1);
    scene.skipPointerMovePicking = true;
    this.instrumentation = new SceneInstrumentation(scene);
    this.placement = new PlacementGhost(scene);

    this.camera = new FreeCamera('cam', this.camPos.clone(), scene);
    this.camera.fov = 0.62;
    this.camera.minZ = 0.5;
    this.camera.maxZ = 1200;
    this.camera.inputs.clear();

    this.hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0.2), scene);
    this.hemi.intensity = 0.35;
    this.sun = new DirectionalLight('sun', new Vector3(-0.45, -1, -0.55).normalize(), scene);
    this.sun.position = new Vector3(40, 80, 60);
    this.sun.intensity = 2.6;

    // Ceu procedural (gradiente em DynamicTexture) + sonda de reflexo: ambiente sem download.
    // Ceu = esfera com cor por vertice (gradiente por altura), sem textura.
    const skyMat = new StandardMaterial('skyMat', scene);
    skyMat.disableLighting = true;
    skyMat.backFaceCulling = false;
    skyMat.fogEnabled = false;
    // Sem luz: cor final = emissivo (1) x cor do vertice.
    skyMat.emissiveColor = new Color3(1, 1, 1);
    skyMat.diffuseColor = new Color3(0, 0, 0);
    skyMat.specularColor = new Color3(0, 0, 0);
    this.sky = MeshBuilder.CreateSphere('sky', { diameter: 900, segments: 24, sideOrientation: Mesh.BACKSIDE, updatable: true }, scene);
    this.sky.material = skyMat;
    this.sky.isPickable = false;
    this.sky.infiniteDistance = true;

    this.probe = new ReflectionProbe('env', 128, scene, true, true);
    this.probe.renderList!.push(this.sky);
    this.probe.refreshRate = 0; // RENDER_ONCE: so quando o tema muda
    scene.environmentTexture = this.probe.cubeTexture;
    scene.environmentIntensity = 0.9;

    this.ground = MeshBuilder.CreateDisc('ground', { radius: 220, tessellation: 64 }, scene);
    this.ground.rotation.x = Math.PI / 2;
    this.ground.position.y = -1.001;
    this.ground.receiveShadows = true;
    this.ground.material = new PBRMaterial('groundMat', scene);
    this.ground.material.backFaceCulling = false;

    // Pedestais e linhas de chegada: 1 malha cada com thin instances (2 draws, nao 14).
    this.pedestals = MeshBuilder.CreateBox('pedestal', { size: 1 }, scene);
    this.pedestals.receiveShadows = true;
    this.pedestals.material = new PBRMaterial('pedMat', scene);
    this.goals = MeshBuilder.CreateBox('goal', { size: 1 }, scene);
    const goalMat = new PBRMaterial('goalMat', scene);
    goalMat.unlit = true;
    goalMat.alpha = 0.6;
    this.goals.material = goalMat;
    this.pedestals.alwaysSelectAsActiveMesh = this.goals.alwaysSelectAsActiveMesh = true;

    for (let g = 0; g < 3; g++) {
      const box = MeshBuilder.CreateBox(`cubes${g}`, { size: 1 }, scene);
      const mat = new PBRMaterial(`cubeMat${g}`, scene);
      box.material = mat;
      box.receiveShadows = true;
      box.alwaysSelectAsActiveMesh = true;
      this.bindBatch(box, this.batches[g]!, g);
      this.cubeMeshes.push(box);
      this.cubeMats.push(mat);
    }

    // Sombra em cascata quando o motor deixa; senao sombra comum.
    let shadow: ShadowGenerator;
    if (CascadedShadowGenerator.IsSupported) {
      const csm = new CascadedShadowGenerator(2048, this.sun);
      csm.numCascades = 3;
      csm.lambda = 0.8;
      csm.shadowMaxZ = 260;
      csm.stabilizeCascades = true;
      shadow = csm;
    } else {
      shadow = new ShadowGenerator(2048, this.sun);
      shadow.usePercentageCloserFiltering = true;
    }
    shadow.bias = 0.002;
    for (const m of this.cubeMeshes) shadow.addShadowCaster(m);
    shadow.addShadowCaster(this.pedestals);
    this.avatars = new AvatarCrew(scene, shadow);

    this.pipeline = new DefaultRenderingPipeline('post', true, scene, [this.camera]);
    this.pipeline.samples = 4;
    this.pipeline.bloomEnabled = true;
    this.pipeline.bloomThreshold = 0.85;
    this.pipeline.bloomWeight = 0.45;
    this.pipeline.bloomKernel = 48;
    this.pipeline.bloomScale = 0.5;
    this.pipeline.imageProcessingEnabled = true;
    this.pipeline.imageProcessing.toneMappingEnabled = true;
    this.pipeline.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    this.pipeline.imageProcessing.exposure = 1.05;
    this.pipeline.imageProcessing.vignetteEnabled = true;
    this.pipeline.imageProcessing.vignetteWeight = 1.2;

    // Poeira do pouso: 1 sistema por vaga, criado uma vez.
    const dot = new DynamicTexture('dot', 32, scene, false);
    const dctx = dot.getContext();
    const grd = dctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    dctx.fillStyle = grd;
    dctx.fillRect(0, 0, 32, 32);
    dot.hasAlpha = true;
    dot.update();
    for (let i = 0; i < 7; i++) {
      const ps = new ParticleSystem(`dust${i}`, 60, scene);
      ps.particleTexture = dot;
      ps.emitter = new Vector3(0, -100, 0);
      ps.minEmitBox = new Vector3(-0.6, 0, -0.6);
      ps.maxEmitBox = new Vector3(0.6, 0, 0.6);
      ps.direction1 = new Vector3(-2, 1.5, -2);
      ps.direction2 = new Vector3(2, 3, 2);
      ps.gravity = new Vector3(0, -6, 0);
      ps.minSize = 0.15; ps.maxSize = 0.45;
      ps.minLifeTime = 0.25; ps.maxLifeTime = 0.6;
      ps.emitRate = 0;
      ps.manualEmitCount = 0;
      ps.blendMode = ParticleSystem.BLENDMODE_ADD;
      ps.start();
      this.bursts.push(ps);
    }

    // Raios da magia: 3 cilindros criados uma vez.
    for (let i = 0; i < 3; i++) {
      const mesh = MeshBuilder.CreateCylinder(`beam${i}`, { height: 1, diameter: 0.8, tessellation: 8 }, scene);
      const beamMat = new StandardMaterial(`beamMat${i}`, scene);
      beamMat.disableLighting = true;
      beamMat.emissiveColor = new Color3(1, 1, 1);
      mesh.material = beamMat;
      mesh.isVisible = false;
      this.beams.push({ mesh, until: 0 });
    }

    this.setTheme('arcane');
    this.setSeats(7, true);
    this.setQuality('high');
    scene.onBeforeRenderObservable.add(() => this.frame());
  }

  /**
   * Malha com 0 instancias fica invisivel (nunca thinInstanceCount = 0): medido no E2E, se o Babylon
   * compila o shader da malha com 0 instancias, a cor por instancia nao entra depois e tudo sai cinza.
   */
  private setCount(mesh: Mesh, n: number): void {
    mesh.isVisible = n > 0;
    mesh.thinInstanceCount = Math.max(1, n);
  }

  private bindBatch(mesh: Mesh, b: InstanceBatch, g: number): void {
    this.bound[g] = b.matrices;
    mesh.thinInstanceSetBuffer('matrix', b.matrices, 16, false);
    mesh.thinInstanceSetBuffer('color', b.colors, 4, false);
    this.setCount(mesh, 0);
  }

  setTheme(id: ThemeId): void {
    this.theme = id;
    const look: ThemeLook = THEMES[id];
    const pos = this.sky.getVerticesData('position')!;
    const colors = new Float32Array((pos.length / 3) * 4);
    for (let i = 0; i < pos.length / 3; i++) {
      const h = pos[i * 3 + 1]! / 450; // -1..1
      const top = h > 0 ? look.skyTop : look.ground;
      const t = h > 0 ? Math.min(1, h * 1.6) : Math.min(1, -h * 8);
      for (let c = 0; c < 3; c++) colors[i * 4 + c] = look.skyHorizon[c]! + (top[c]! - look.skyHorizon[c]!) * t;
      colors[i * 4 + 3] = 1;
    }
    this.sky.setVerticesData('color', colors);
    this.probe.cubeTexture.resetRefreshCounter();

    this.lastFillTick = -1;
    this.sun.diffuse = c3(look.sun);
    this.hemi.groundColor = c3(look.ground);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.0035;
    this.scene.fogColor = c3(look.skyHorizon).scale(0.5);

    const gm = this.ground.material as PBRMaterial;
    gm.albedoColor = c3(look.ground);
    gm.metallic = id === 'datacenter' ? 0.6 : 0;
    gm.roughness = id === 'datacenter' ? 0.35 : 0.95;
    const pm = this.pedestals.material as PBRMaterial;
    pm.albedoColor = c3(look.pedestal);
    pm.metallic = id === 'datacenter' ? 0.8 : 0;
    pm.roughness = id === 'datacenter' ? 0.4 : 0.8;
    const goalMat = this.goals.material as PBRMaterial;
    goalMat.albedoColor = c3(look.goal);
    goalMat.emissiveColor = c3(look.goal);

    look.groups.forEach((g, i) => {
      const m = this.cubeMats[i]!;
      m.metallic = g.metallic;
      m.roughness = g.roughness;
      m.albedoColor = new Color3(1, 1, 1);
      m.albedoTexture?.dispose();
      m.albedoTexture = grainTexture(this.scene, g.grain);
      m.emissiveColor = new Color3(g.emissive, g.emissive, g.emissive);
      // Cristal / neon: sem luz, cor HDR da instancia (o bloom pega).
      m.unlit = g.unlit;
      this.boost[i] = g.boost;
    });
  }

  /** Coloca n pedestais no arco. `lockZ` = 2.5D (pedestal fino). */
  setSeats(n: number, lockZ: boolean): void {
    this.places = arcLayout(n);
    this.lockZ = lockZ;
    const depth = lockZ ? PHYSICS.pedestalHalfDepth25D : PHYSICS.pedestalHalfDepth3D;
    const ped = new Float32Array(16 * Math.max(1, n));
    const goal = new Float32Array(16 * Math.max(1, n));
    const q = new Quaternion();
    const m = new Matrix();
    this.places.forEach((p, i) => {
      Quaternion.RotationYawPitchRollToRef(p.yaw, 0, 0, q);
      Matrix.ComposeToRef(new Vector3(PHYSICS.pedestalHalfWidth * 2, 1, depth * 2), q, new Vector3(p.x, -0.5, p.z), m);
      m.copyToArray(ped, i * 16);
      Matrix.ComposeToRef(new Vector3(PHYSICS.pedestalHalfWidth * 2 + 2, 0.08, depth * 2 + 0.6), q, new Vector3(p.x, this.goal ?? -50, p.z), m);
      m.copyToArray(goal, i * 16);
    });
    this.pedestals.thinInstanceSetBuffer('matrix', ped, 16, false);
    this.goals.thinInstanceSetBuffer('matrix', goal, 16, false);
    this.pedestals.thinInstanceCount = this.goals.thinInstanceCount = n;
    this.goals.isVisible = this.goal !== null;
    while (this.seatScreen.length < n) this.seatScreen.push({ x: 0, y: 0, visible: false });
    this.seatScreen.length = n;
    this.refreshPlacement();
  }

  setGoal(goal: number | null): void {
    this.goal = goal;
    this.setSeats(this.places.length, this.lockZ);
  }

  addShapes(list: readonly BodyShape[]): void {
    for (const s of list) this.shapes.set(s.id, s);
  }

  /** A dica publica vale nas duas TVs; resultados e lobby a retiram sem esperar outro tick. */
  setPlacementVisible(on: boolean): void {
    if (this.showPlacement === on) return;
    this.showPlacement = on;
    this.refreshPlacement();
  }

  private refreshPlacement(): void {
    this.placement.update(this.showPlacement ? this.buffer.next : null, this.places);
  }

  /** Novo snapshot: so guarda (e deriva eventos). O desenho e no proximo quadro. */
  push(snap: MatchSnapshot, nowMs: number): void {
    const prev = this.buffer.next;
    if (prev && snap.tick <= prev.tick) return;
    // Os mapas andam junto com o buffer: prev2 <- prev <- next.
    indexBodies(this.buffer.prev, this.prev2ById);
    this.buffer.push(snap, nowMs);
    indexBodies(prev, this.prevById);
    collectStress(snap, this.stress);
    collectTints(snap, this.tints);
    this.cues.push(snap, nowMs);
    if (snap.seats.length !== this.places.length) this.setSeats(snap.seats.length, this.lockZ);
    else this.refreshPlacement();
    this.avatars.setCharacters(snap.seats.map((s) => s.character));
    this.avatars.setWinner(snap.winner);
    const hard = (seat: number) => wasHardDrop(seat, prev, this.prev2ById);
    for (const e of snap.events) { react(e, this.sink, hard); this.seen[e.type]++; }
    if (wonNow(prev, snap) !== null) this.sink.sound('win');
  }

  /** Esquece a partida (lobby / jogar de novo). */
  reset(): void {
    this.buffer.clear();
    this.refreshPlacement();
    this.shapes.clear();
    this.prevById.clear();
    this.prev2ById.clear();
    this.stress.clear();
    this.cues.reset();
    this.lastFillTick = -1;
    for (const mesh of this.cubeMeshes) this.setCount(mesh, 0);
    this.cubes = 0;
    this.avatars.setWinner(null);
  }

  /** Mundo a partir de um ponto local da vaga. */
  private local(seat: number, x: number, y: number, z: number, out: Vector3): Vector3 {
    const p = this.places[seat];
    if (!p) return out.set(0, -100, 0);
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    return out.set(p.x + x * c + z * s, y, p.z - x * s + z * c);
  }

  burst(seat: number, x: number, y: number, z: number, hard: boolean): void {
    const ps = this.bursts[seat];
    if (!ps || this.still) return;
    this.local(seat, x, y - 0.5, z, ps.emitter as Vector3);
    ps.manualEmitCount = hard ? 50 : 18;
    if (hard) this.shake = Math.min(1, this.shake + 0.35);
  }

  /** Raio do lancador ate o alvo (cor do personagem). Dura `ms`. */
  castBeam(from: number, to: number, color: string, ms = this.beamMs): void {
    const a = this.local(from, 0, this.heightOf(from) + 2, 0, new Vector3());
    // Light (to = from): o raio sobe da propria torre.
    const b = to === from ? a.add(new Vector3(0, 14, 0)) : this.local(to, 0, this.heightOf(to) + 1, 0, new Vector3());
    const d = b.subtract(a);
    // O raio livre (ou o mais velho) leva o novo.
    const slot = this.beams.reduce((x, y) => (x.until <= y.until ? x : y));
    const beam = slot.mesh;
    beam.position.copyFrom(a.add(b).scale(0.5));
    beam.scaling.set(1, d.length(), 1);
    const dir = d.normalize();
    const axis = Vector3.Cross(Vector3.Up(), dir);
    const angle = Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(Vector3.Up(), dir))));
    beam.rotationQuaternion = axis.lengthSquared() < 1e-6 ? Quaternion.Identity() : Quaternion.RotationAxis(axis.normalize(), angle);
    (beam.material as StandardMaterial).emissiveColor = Color3.FromHexString(color).scale(3);
    beam.isVisible = true;
    slot.until = performance.now() + ms;
    this.shake = Math.min(1, this.shake + 0.2);
  }

  /** Quantos raios estao na tela. */
  get beamVisible(): number {
    return this.beams.filter((b) => b.mesh.isVisible).length;
  }

  heightOf(seat: number): number {
    return this.buffer.next?.seats[seat]?.height ?? 0;
  }

  /** Ponto local da vaga em pixels CSS (para rotulos HTML). */
  project(seat: number, x: number, y: number, out: SeatScreen): SeatScreen {
    this.local(seat, x, y, 0, this.tmp);
    const vp = this.camera.viewport.toGlobal(this.engine.getRenderWidth(), this.engine.getRenderHeight());
    Vector3.ProjectToRef(this.tmp, this.ident, this.scene.getTransformMatrix(), vp, this.tmpOut);
    const k = this.engine.getRenderWidth() / Math.max(1, this.engine.getRenderingCanvasClientRect()?.width ?? this.engine.getRenderWidth());
    out.x = this.tmpOut.x / k;
    out.y = this.tmpOut.y / k;
    out.visible = this.tmpOut.z > 0 && this.tmpOut.z < 1;
    return out;
  }

  private frame(): void {
    const now = performance.now();
    const next = this.buffer.next;
    if (next) {
      const alpha = this.buffer.alpha(now);
      // Mesmo tick e mesmo alpha (snapshot parado, tela de resultado): nada a refazer.
      if (next.tick !== this.lastFillTick || alpha !== this.lastAlpha || this.cues.flashing(now)) {
        this.cubes = fillInstances(
          { next, prevById: this.prevById, prev2ById: this.prev2ById, alpha, places: this.places, shapes: this.shapes, stress: this.stress, tints: this.tints, boost: this.boost, welded: this.cues.welded, flash: this.flashAt },
          this.batches,
        );
        for (let g = 0; g < 3; g++) {
          const mesh = this.cubeMeshes[g]!, b = this.batches[g]!;
          // Buffer trocado (cresceu): religa; senao so avisa a GPU.
          if (this.bound[g] !== b.matrices) this.bindBatch(mesh, b, g);
          this.setCount(mesh, b.count);
          mesh.thinInstanceBufferUpdated('matrix');
          mesh.thinInstanceBufferUpdated('color');
        }
        this.lastFillTick = next.tick;
        this.lastAlpha = alpha;
      }
    }
    for (const b of this.beams) if (b.mesh.isVisible && now > b.until) b.mesh.isVisible = false;
    this.avatars.update(this.places, now, this.still);

    // Camera: enquadra todas as vagas e sobe com a torre mais alta.
    let tallest = 0;
    if (next) for (const s of next.seats) tallest = Math.max(tallest, s.height);
    // Palco do lobby: camera parada (a torre demo cresce sem puxar o enquadramento) e sem meta.
    const f = this.stage
      ? frameCamera(this.places, 0, null, this.camera.fov, this.engine.getAspectRatio(this.camera), this.stage)
      : frameCamera(this.places, tallest, this.goal, this.camera.fov, this.engine.getAspectRatio(this.camera));
    const k = this.camReady ? Math.min(1, this.engine.getDeltaTime() / 400) : 1;
    this.camReady = true;
    this.camPos.x += (f.pos.x - this.camPos.x) * k;
    this.camPos.y += (f.pos.y - this.camPos.y) * k;
    this.camPos.z += (f.pos.z - this.camPos.z) * k;
    this.camTarget.x += (f.target.x - this.camTarget.x) * k;
    this.camTarget.y += (f.target.y - this.camTarget.y) * k;
    this.camTarget.z += (f.target.z - this.camTarget.z) * k;
    this.camera.position.copyFrom(this.camPos);
    if (this.shake > 0.001 && !this.still) {
      const t = now * 0.05;
      this.camera.position.x += Math.sin(t * 1.7) * this.shake * 0.35;
      this.camera.position.y += Math.cos(t * 2.3) * this.shake * 0.25;
      this.shake *= Math.pow(0.02, this.engine.getDeltaTime() / 1000);
    }
    this.camera.setTarget(this.camTarget);

    // Pontos do HUD (acima de cada torre) em pixels CSS.
    for (let i = 0; i < this.places.length; i++) this.project(i, 0, Math.max(this.heightOf(i), 0) + 1.2, this.seatScreen[i]!);
  }

  quality: Quality = 'high';
  /** Enquadramento de palco (lobby); null na partida. */
  stage: StageFrame | null = null;
  /** Eventos recebidos por tipo (E2E e ?debug=1). */
  readonly seen: Record<GameEventType, number> = { cast: 0, hit: 0, blocked: 0, land: 0, lost: 0, charge: 0 };

  /**
   * high = MSAA 4x + bloom + sombra; low = sem MSAA, FXAA, sem bloom, sem sombra, render a 2/3 da tela.
   * O main desce para low sozinho se o quadro passar do orcamento (notebook fraco).
   */
  setQuality(q: Quality): void {
    this.quality = q;
    const high = q === 'high';
    this.pipeline.samples = high ? 4 : 1;
    this.pipeline.fxaaEnabled = !high;
    this.pipeline.bloomEnabled = high;
    this.sun.shadowEnabled = high;
    this.engine.setHardwareScalingLevel(high ? 1 / Math.min(2, window.devicePixelRatio || 1) : 1.5);
    this.avatars.setQuality(q);
  }

  /** Para o teste de pixel e o ?debug=1: o que esta ligado. */
  stats(): { engine: EngineKind; quality: Quality; drawCalls: number; cubes: number; hintCells: number; bloom: boolean; tonemap: number; groups: string[]; perGroup: number[]; firstColor: number[][]; seen: Record<GameEventType, number> } {
    return {
      engine: this.kind,
      quality: this.quality,
      drawCalls: this.instrumentation.drawCallsCounter.current,
      cubes: this.cubes,
      hintCells: this.placement.count,
      bloom: this.pipeline.bloomEnabled,
      tonemap: this.pipeline.imageProcessing.toneMappingType,
      groups: [...THEMES[this.theme].groupNames],
      perGroup: this.batches.map((b) => b.count),
      seen: { ...this.seen },
      firstColor: this.batches.map((b) => Array.from(b.colors.subarray(0, 3)).map((x) => +x.toFixed(2))),
    };
  }
}
