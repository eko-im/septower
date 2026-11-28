// A tropa na arena: 1 bonequinho por vaga, no chao ao lado do pedestal, virado para a camera.
// So desenha: le o personagem da vaga, o vencedor e as magias recebidas; nao muda estado de jogo.
import { Color3, type Scene, type ShadowGenerator } from '@babylonjs/core';
import type { CharacterId } from '@septower/shared/view';
import { avatarMaterials, buildAvatar, type AvatarMaterials, type BuiltAvatar } from './build.js';
import { AVATARS } from './spec.js';
import { CHEER_STILL, FLINCH_PEAK, moodOf, poseAt, type Mood } from './pose.js';

/** Onde o boneco fica no referencial da vaga (x para a direita do pedestal, chao em y = -1). */
export const STAND = { x: 3.7, y: -1, z: 0.8, turn: -0.3, scale: 2.1 } as const;

export interface SeatPlaceLike { x: number; z: number; yaw: number }

interface Slot {
  character: CharacterId | null;
  avatar: BuiltAvatar | null;
  hitAt: number | null;
  cheering: boolean;
}

const HURT = new Color3(1, 0.15, 0.1);
/** Abertura dos bracos (rad) na pose maos na cintura. */
export const HIPS = 0.6;

export class AvatarCrew {
  private readonly mats: AvatarMaterials;
  private readonly slots: Slot[] = [];
  private segments = 16;
  private clock = 0;
  private lastNow: number | null = null;

  constructor(private readonly scene: Scene, private readonly shadow: ShadowGenerator | null = null) {
    this.mats = avatarMaterials(scene);
  }

  /** Personagem de cada vaga (null = sem boneco). Troca so o que mudou. */
  setCharacters(chars: readonly (CharacterId | null)[]): void {
    while (this.slots.length < chars.length) this.slots.push({ character: null, avatar: null, hitAt: null, cheering: false });
    for (let i = this.slots.length - 1; i >= chars.length; i--) this.drop(i);
    this.slots.length = chars.length;
    chars.forEach((c, i) => {
      const slot = this.slots[i]!;
      if (slot.character === c && (c === null || slot.avatar)) return;
      this.dispose(slot);
      slot.character = c;
      if (c) slot.avatar = this.make(c);
    });
  }

  /** Vaga que venceu comemora (null = ninguem). */
  setWinner(seat: number | null): void {
    this.slots.forEach((s, i) => { s.cheering = i === seat; });
  }

  /** Magia acertou a vaga: susto. */
  flinch(seat: number): void {
    const s = this.slots[seat];
    if (s) s.hitAt = this.clock;
  }

  /** low = curvas com menos lados (refaz a tropa uma vez). As sombras seguem a luz (a arena desliga no low). */
  setQuality(q: 'high' | 'low'): void {
    const seg = q === 'high' ? 16 : 8;
    if (seg === this.segments) return;
    this.segments = seg;
    for (const s of this.slots) {
      if (!s.character) continue;
      this.dispose(s);
      s.avatar = this.make(s.character);
    }
  }

  /**
   * Por quadro. `still` (cena congelada para screenshot): relogio parado e pose fixa no pico do susto
   * ou da comemoracao, para o pixel-diff nao depender do ritmo dos quadros.
   */
  update(places: readonly SeatPlaceLike[], nowMs: number, still: boolean): void {
    const dt = this.lastNow === null ? 0 : Math.min(0.1, (nowMs - this.lastNow) / 1000);
    this.lastNow = nowMs;
    if (!still) this.clock += dt;
    this.slots.forEach((s, i) => {
      const a = s.avatar;
      const p = places[i];
      if (!a) return;
      a.root.setEnabled(!!p);
      if (!p) return;
      const c = Math.cos(p.yaw), sn = Math.sin(p.yaw);
      a.root.position.set(p.x + STAND.x * c + STAND.z * sn, STAND.y, p.z - STAND.x * sn + STAND.z * c);
      a.root.rotation.y = p.yaw + STAND.turn;
      const age = s.hitAt === null ? null : still ? FLINCH_PEAK : this.clock - s.hitAt;
      const t = still ? (s.cheering ? CHEER_STILL : 0) : this.clock;
      const pose = poseAt(t, i * 1.3, age, s.cheering);
      // Maos na cintura: bracos abertos para fora enquanto nao comemora.
      if (AVATARS[s.character!].idle === 'hands-on-hips' && !s.cheering) { pose.armL -= HIPS; pose.armR += HIPS; }
      const body = a.parts.body;
      body.position.y = (body.metadata as { baseY: number }).baseY + pose.y;
      body.position.x = pose.x;
      body.rotation.x = pose.lean;
      a.parts.head.rotation.x = pose.headTilt;
      a.parts.armL.rotation.z = pose.armL;
      a.parts.armR.rotation.z = pose.armR;
      a.parts.orbit.rotation.y = pose.orbit;
      for (const m of a.meshes) {
        m.renderOverlay = pose.hurt > 0.01;
        m.overlayAlpha = 0.55 * pose.hurt;
      }
    });
  }

  /** Humor de cada vaga (teste e ?debug). */
  moods(): (Mood | null)[] {
    return this.slots.map((s) => (s.avatar ? moodOf(s.hitAt === null ? null : this.clock - s.hitAt, s.cheering) : null));
  }

  /** Bonecos montados agora. */
  get count(): number {
    return this.slots.filter((s) => s.avatar).length;
  }

  private make(c: CharacterId): BuiltAvatar {
    const a = buildAvatar(this.scene, c, this.mats, this.segments);
    a.parts.body.metadata = { baseY: a.parts.body.position.y };
    a.root.scaling.setAll(STAND.scale);
    for (const m of a.meshes) {
      m.overlayColor = HURT;
      if (this.shadow && m.material !== this.mats.glow) this.shadow.addShadowCaster(m);
    }
    return a;
  }

  private dispose(s: Slot): void {
    if (!s.avatar) return;
    for (const m of s.avatar.meshes) this.shadow?.removeShadowCaster(m);
    s.avatar.root.dispose(false, false);
    s.avatar = null;
    s.hitAt = null;
  }

  private drop(i: number): void {
    const s = this.slots[i];
    if (s) this.dispose(s);
  }
}
