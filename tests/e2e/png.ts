// PNG -> RGBA 8 bits, para ler o QR dos pixels do screenshot sem passar pelo navegador.
// Cobre o que o Playwright grava: 8 bits por canal (cinza, RGB, cinza+alfa, RGBA), sem entrelacamento.
import { inflateSync } from 'node:zlib';

export interface Rgba { width: number; height: number; data: Uint8ClampedArray }

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Canais por tipo de cor PNG (8 bits): 0 cinza, 2 RGB, 4 cinza+alfa, 6 RGBA. */
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

export function decodePng(png: Uint8Array): Rgba {
  const buf = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIGNATURE)) throw new Error('nao e PNG');
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat: Buffer[] = [];
  for (let at = 8; at + 8 <= buf.length;) {
    const len = buf.readUInt32BE(at);
    // Screenshot cortado: erro com nome, nao um RangeError de leitura fora do buffer.
    if (at + 12 + len > buf.length) throw new Error('PNG truncado');
    const type = buf.toString('latin1', at + 4, at + 8);
    const body = buf.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const [depth, color, , , interlace] = body.subarray(8, 13);
      channels = CHANNELS[color ?? -1] ?? 0;
      if (depth !== 8 || !channels || interlace !== 0) throw new Error(`PNG nao suportado: ${depth} bits, cor ${color}, entrelacamento ${interlace}`);
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (!width || !height || !idat.length) throw new Error('PNG sem IHDR ou IDAT');
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  if (raw.length < (stride + 1) * height) throw new Error('PNG truncado');
  const px = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? px[row + x - channels]! : 0;
      const b = y > 0 ? px[row - stride + x]! : 0;
      const c = y > 0 && x >= channels ? px[row - stride + x - channels]! : 0;
      const v = raw[src + x]!;
      let p: number;
      switch (filter) {
        case 0: p = v; break;
        case 1: p = v + a; break;
        case 2: p = v + b; break;
        case 3: p = v + ((a + b) >> 1); break;
        case 4: {
          const q = a + b - c;
          const pa = Math.abs(q - a);
          const pb = Math.abs(q - b);
          const pc = Math.abs(q - c);
          p = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
          break;
        }
        default: throw new Error(`filtro PNG ${filter} na linha ${y}`);
      }
      px[row + x] = p & 0xff;
    }
  }
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, j = 0; i < width * height; i++, j += channels) {
    const o = i * 4;
    if (channels >= 3) {
      data[o] = px[j]!;
      data[o + 1] = px[j + 1]!;
      data[o + 2] = px[j + 2]!;
    } else data[o] = data[o + 1] = data[o + 2] = px[j]!;
    data[o + 3] = channels === 4 ? px[j + 3]! : channels === 2 ? px[j + 1]! : 255;
  }
  return { width, height, data };
}
