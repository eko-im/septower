// R10: textos da serie na arena. Fora de serie nada aparece (as capturas de referencia nao mudam).
import { describe, expect, it } from 'vitest';
import type { SeriesState } from '@septower/shared/net';
import { seriesLabel, seriesNote } from '../src/ui.js';

const sr = (index: number, done = false): SeriesState => ({ episode: index as 1, index, of: 4, totals: [], nextInSeconds: done ? null : 8, done });

describe('serie na arena (R10)', () => {
  it('HUD: "Ep. X de N" so em serie', () => {
    expect(seriesLabel(null)).toBe('');
    expect(seriesLabel(undefined)).toBe('');
    expect(seriesLabel(sr(2))).toBe('Ep. 2 de 4');
  });

  it('resultados: contagem do intervalo e fim da serie', () => {
    expect(seriesNote(null, null)).toBe('');
    expect(seriesNote(sr(1), null)).toBe('Episódio 1 de 4 · próximo em 8\u00a0s');
    expect(seriesNote(sr(1), 3)).toBe('Episódio 1 de 4 · próximo em 3\u00a0s');
    expect(seriesNote(sr(1), -1)).toBe('Episódio 1 de 4 · próximo em 0\u00a0s');
    expect(seriesNote(sr(4, true), null)).toBe('Fim da série (4 episódios)');
  });
});

describe('resultados em serie cabem na TV (review #93)', () => {
  it('em serie o placar somado toma o lugar da tabela do episodio: 1 tabela so na tela', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/ui.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/this\.table\.hidden = !!sr;/);
    expect(readFileSync(new URL('../index.html', import.meta.url), 'utf8')).toMatch(/\.results table\[hidden\] \{ display: none; \}/);
  });
});
