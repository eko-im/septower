// Projeção ortográfica em CPU. Recebe as malhas reais de buildAvatar; não cria Engine WebGL, câmera ou janela.
import { crc32, deflateSync } from 'node:zlib';
import type { BuiltAvatar } from '../packages/avatars/src/build.js';

// PNG RGBA mínimo: um filtro 0 por linha, sem perfil, autor ou metadados do host.
function pngChunk(name: string, data: Buffer): Buffer {
  const out = Buffer.allocUnsafe(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(name, 4, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export function miniatura(avatar: BuiltAvatar): string {
  const w = 264, h = 270, scale = 91;
  const stride = 1 + w * 4, pixels = Buffer.alloc(stride * h);
  const zbuf = new Float32Array(w * h).fill(-Infinity);
  const yaw = 0.21, pitch = 0.13, c = Math.cos(yaw), s = Math.sin(yaw), u = Math.cos(pitch), v = Math.sin(pitch);
  for (const mesh of avatar.meshes) {
    const pos = mesh.getVerticesData('position')!, normal = mesh.getVerticesData('normal')!;
    const color = mesh.getVerticesData('color')!, indices = mesh.getIndices()!;
    const m = mesh.computeWorldMatrix(true).m;
    const verts = new Float32Array(pos.length / 3 * 6);
    for (let j = 0, k = 0; j < pos.length; j += 3, k += 6) {
      const x = pos[j]!, y = pos[j + 1]!, z = pos[j + 2]!;
      const X = x*m[0]! + y*m[4]! + z*m[8]! + m[12]!, Y = x*m[1]! + y*m[5]! + z*m[9]! + m[13]!, Z = x*m[2]! + y*m[6]! + z*m[10]! + m[14]!;
      const d = X*s + Z*c;
      verts[k] = w/2 + scale*(X*c - Z*s); verts[k+1] = h-12 - scale*(Y*u - d*v); verts[k+2] = Y*v + d*u;
      const lit = mesh.material?.name === 'avatar-glow' ? 1 : 0.66 + 0.38*Math.max(0, -0.42*normal[j]! + 0.68*normal[j+1]! + 0.60*normal[j+2]!);
      for (let ch=0; ch<3; ch++) verts[k+3+ch] = Math.min(255, color[j/3*4+ch]!*lit*255);
    }
    for (let j = 0; j < indices.length; j += 3) {
      const a=indices[j]!*6, b=indices[j+1]!*6, t=indices[j+2]!*6;
      const ax=verts[a]!, ay=verts[a+1]!, bx=verts[b]!, by=verts[b+1]!, tx=verts[t]!, ty=verts[t+1]!;
      const area=(by-ty)*(ax-tx)+(tx-bx)*(ay-ty);
      if (Math.abs(area)<0.0001) continue;
      const y0=Math.max(0,Math.floor(Math.min(ay,by,ty))), y1=Math.min(h-1,Math.ceil(Math.max(ay,by,ty)));
      const x0=Math.max(0,Math.floor(Math.min(ax,bx,tx))), x1=Math.min(w-1,Math.ceil(Math.max(ax,bx,tx)));
      for (let y=y0; y<=y1; y++) for (let x=x0; x<=x1; x++) {
        const dx=x+0.5-tx, dy=y+0.5-ty;
        const p=((by-ty)*dx+(tx-bx)*dy)/area, q=((ty-ay)*dx+(ax-tx)*dy)/area, r=1-p-q;
        if (p<0 || q<0 || r<0) continue;
        const i=y*w+x, depth=p*verts[a+2]!+q*verts[b+2]!+r*verts[t+2]!;
        if (depth<zbuf[i]!) continue;
        const offset = y * stride + 1 + x * 4;
        zbuf[i]=depth; pixels[offset+3]=255;
        for (let ch=0; ch<3; ch++) pixels[offset+ch]=Math.round(p*verts[a+3+ch]!+q*verts[b+3+ch]!+r*verts[t+3+ch]!);
      }
    }
  }
  if (!zbuf.some(Number.isFinite)) throw Error(`Malha vazia: ${avatar.id}`);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0); header.writeUInt32BE(h, 4);
  header[8] = 8; header[9] = 6; // 8 bits, RGBA
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(pixels)), pngChunk('IEND', Buffer.alloc(0))]).toString('base64');
}
