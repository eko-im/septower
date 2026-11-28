// Selo do HUD: o "s" de segundos nunca quebra sozinho para a linha de baixo (review do #61).
// Numero e unidade ficam presos por espaco nao separavel (\u00a0); o texto visivel nao muda.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SPELL_CUE, secs } from '../src/cues.js';

const NBSP = '\u00a0';
const src = new URL('../src/', import.meta.url);

describe('HUD: numero + "s" sem quebra', () => {
  it('secs usa virgula e espaco nao separavel', () => {
    expect(secs(0.25)).toBe(`0,25${NBSP}s`);
    expect(secs(3)).toBe(`3${NBSP}s`);
  });

  it('selos de supremo com segundos usam espaco nao separavel', () => {
    const texts = Object.values(SPELL_CUE).flatMap((c) => [c.light, c.dark]).filter((t): t is string => !!t && /\ds\b/.test(t.replace(/\s/g, '')));
    expect(texts.length).toBeGreaterThan(0);
    for (const t of texts) expect(t, t).not.toMatch(/\d s\b/);
  });

  it('nenhum texto do HUD em src/ poe espaco normal antes do "s" de segundos', () => {
    const bad: string[] = [];
    for (const f of readdirSync(src).filter((x) => x.endsWith('.ts'))) {
      readFileSync(new URL(f, src), 'utf8').split('\n').forEach((line, i) => {
        // Template que termina em "<numero ou ${...}> s" (ex.: `+${x} s`).
        if (/(\d|\}) s[`'"]/.test(line)) bad.push(`${f}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(bad).toEqual([]);
  });
});
