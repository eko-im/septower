// O teto de 20 msg/s nao e alcancado por nenhum personagem de hoje (o mais rapido, Fernando, da 50 ms
// pela espera do jogo). Aqui um modificador falso bem rapido prova que o teto segura.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/shared.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/shared.js')>();
  return { ...real, resolveModifiers: () => ({ ...real.resolveModifiers(null), inputCooldownMul: 0.1 }) };
});

const { repeatIntervalMs } = await import('../src/input.js');

describe('teto da repeticao do move segurado', () => {
  it('espera de 1 tick (8 ms) sobe para 1000/20 = 50 ms', () => {
    expect(repeatIntervalMs('fernando')).toBe(1000 / 20);
  });
});
