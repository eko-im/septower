import { Color3, MeshBuilder, RawTexture, StandardMaterial, Texture, type InstancedMesh, type Mesh, type Scene } from '@babylonjs/core';
import type { MatchSnapshot } from '@septower/shared/view';
import type { SeatPlace } from './layout.js';
import { PHYSICS } from './shared.js';

/** Borda escura + filete menta nos dois temas; o miolo deixa ver o que ha atras. */
function ghostCube(scene: Scene): Mesh {
  const size = 16, pixels = new Uint8Array(size * size * 4);
  const rim = [10, 35, 39, 255], line = [134, 255, 209, 245], face = [42, 226, 164, 108];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
    pixels.set(edge === 0 ? rim : edge < 3 ? line : face, 4 * (y * size + x));
  }
  const texture = RawTexture.CreateRGBATexture(pixels, size, size, scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
  texture.hasAlpha = true;
  const mat = new StandardMaterial('copiloto', scene);
  mat.disableLighting = true;
  mat.emissiveColor = Color3.White();
  mat.diffuseTexture = texture;
  mat.useAlphaFromDiffuseTexture = true;
  mat.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  // Mesmo depth test dos corpos; menor que o cubo real (0,94) para ele ocultar a dica ao coincidir.
  const mesh = MeshBuilder.CreateBox('copiloto-0', { size: 0.9 * PHYSICS.cellSize }, scene);
  mesh.material = mat;
  return mesh;
}

/** Desenha a recomendacao recebida com a peca, nao uma previsao refeita quando a torre mexe. */
export class PlacementGhost {
  private source?: Mesh;
  private readonly cells: (Mesh | InstancedMesh)[] = [];
  count = 0;

  constructor(private readonly scene: Scene) {}

  /** No snapshot/troca de tela, nunca no render loop. Malha, instancias, material e textura pertencem a Scene. */
  update(snap: MatchSnapshot | null, places: readonly SeatPlace[]): void {
    let n = 0;
    if (snap && snap.winner === null) for (const seat of snap.seats) {
      const hint = seat.placementHint, place = places[seat.index];
      if (!hint || !place || seat.character !== 'emilson' || seat.finished || seat.eliminated) continue;
      const c = Math.cos(place.yaw), s = Math.sin(place.yaw);
      for (const cell of hint.cells) {
        let mesh = this.cells[n];
        if (!mesh) {
          mesh = this.source ? this.source.createInstance(`copiloto-${n}`) : (this.source = ghostCube(this.scene));
          mesh.isPickable = false;
          this.cells.push(mesh);
        }
        const x = hint.x + cell[0] * PHYSICS.cellSize, y = hint.y + cell[1] * PHYSICS.cellSize, z = hint.z + cell[2] * PHYSICS.cellSize;
        const wx = place.x + x * c + z * s, wz = place.z - x * s + z * c;
        if (!mesh.position.equalsToFloats(wx, y, wz)) mesh.position.set(wx, y, wz);
        if (mesh.rotation.y !== place.yaw) mesh.rotation.y = place.yaw;
        if (n >= this.count) mesh.setEnabled(true);
        n++;
      }
    }
    for (let i = n; i < this.count; i++) this.cells[i]!.setEnabled(false);
    this.count = n;
  }
}
