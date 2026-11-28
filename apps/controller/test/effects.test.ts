import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EFFECT_IDS, type EffectId, type MatchSnapshot } from '@septower/shared/view';
import { effectBaseView, effectView, lockReasons } from '../src/effects.js';

const fixture = JSON.parse(readFileSync(new URL('../../../packages/shared/fixtures/snapshot-7.json', import.meta.url), 'utf8')) as MatchSnapshot;

describe('todo EFFECT_ID tem desenho', () => {
  it.each(EFFECT_IDS)('%s', (id) => {
    const v = effectBaseView(id);
    expect(v.icon.length).toBeGreaterThan(0);
    expect(v.text.length).toBeGreaterThan(2);
  });
  it('textos diferentes entre si (um desenho nao cobre dois efeitos)', () => {
    const texts = EFFECT_IDS.map((id) => effectBaseView(id).text);
    expect(new Set(texts).size).toBe(texts.length);
  });
  it('stress:<id> usa o desenho de stress', () => {
    expect(effectView('stress:42' as EffectId)).toEqual(effectBaseView('stress'));
  });
  it('id fora da lista quebra alto, nao some calado', () => {
    expect(() => effectBaseView('novo' as never)).toThrow('efeito sem desenho');
  });
  it('fixture de 7 vagas: todo efeito desenha e o que trava vira motivo', () => {
    const ids = new Set<string>();
    for (const s of fixture.seats) {
      const { bodies: _b, ...own } = s;
      const locks = lockReasons({ ...own, targets: [] }, 120);
      for (const e of s.effects) {
        ids.add(e.id.split(':')[0]!);
        const v = effectView(e.id);
        if (v.blocks) expect(locks.map((l) => l.text)).toContain(v.text);
      }
    }
    expect([...ids].sort()).toEqual([...EFFECT_IDS].sort());
  });
});
