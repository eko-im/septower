// O card diz as regras que mudam o efeito do personagem (rules.ts), em pt-BR, lidas dos numeros (R17-R34, #33).
import { describe, expect, it } from 'vitest';
import { ROSTER } from '../src/shared.js';
import { cardExceptions, ruleChanges } from '../src/exceptions.js';

describe('card: exceções das regras', () => {
  it.each(ROSTER.map((c) => c.id))('%s: todo modificador trocado por regra tem frase', (id) => {
    for (const c of ruleChanges(id)) expect(c.phrase, `${id} em ${c.where}`).not.toBeUndefined();
  });

  it('R34 Jonas: SURVIVAL Sexta 6 vagas, o laço não puxa', () => {
    expect(cardExceptions('jonas')).toEqual(['Na SURVIVAL Sexta 18h com 6 vagas: o laço da suprema não puxa a peça do rival.']);
  });
  it('R34 Yara: SURVIVAL Sexta 6 vagas sem escudo; R17 RACE Sexta hard drop 15%', () => {
    expect(cardExceptions('yara')).toEqual([
      'Na RACE Sexta 18h: hard drop 15% mais lento.',
      'Na SURVIVAL Sexta 18h com 6 vagas: a Planta Aprovada não dá escudo.',
    ]);
  });
  it('R30/R32 Ivo: SURVIVAL Sexta 6 vagas, sem tremor e folga maior', () => {
    expect(cardExceptions('ivo')).toEqual(['Na SURVIVAL Sexta 18h com 6 vagas: o encaixe torto não treme e a folga do encaixe é maior.']);
  });
  it('R31 Zeno: SURVIVAL Sexta 6 vagas e RACE INTERN (R38), a peça não pula', () => {
    // Review #142: linhas separadas, para "com 6 vagas" não parecer valer também na RACE INTERN.
    expect(cardExceptions('zeno')).toEqual(['Na RACE INTERN: a peça não pula ao levar magia.', 'Na SURVIVAL Sexta 18h com 6 vagas: a peça não pula ao levar magia.']);
  });
  it('R22 Tavio e Otto: light sem efeito onde a regra desliga', () => {
    expect(cardExceptions('tavio')).toEqual(['Na PUZZLE Sexta 18h e SURVIVAL Sexta 18h: a Orquestração Swarm não corrige bloco.']);
    expect(cardExceptions('otto')).toContain('Na RACE STAFF: a peça acoplada vem a cada 18 peças.');
    expect(cardExceptions('otto').some((x) => x.includes('SURVIVAL Sexta 18h') && x.includes('não faz ponte'))).toBe(true);
  });
  it('Aurélio: na PUZZLE e na SURVIVAL Sexta 18h o Quality Gate perdoa 1 perda (R19, R36); RACE INTERN sem o +0,25 s (R38)', () => {
    expect(cardExceptions('ciro')).toEqual(['Na RACE INTERN: chega sem a estabilidade extra.', 'Na PUZZLE INTERN, PUZZLE PLENO, PUZZLE STAFF, PUZZLE Sexta 18h e SURVIVAL Sexta 18h: o Quality Gate perdoa 1 perda, não 3.']);
  });
  it('quem nenhuma regra muda não ganha linha', () => {
    expect(cardExceptions('brisa')).toEqual([]);
  });
});

describe('main.ts desenha as exceções no card', () => {
  it('cada card ganha uma linha "Exceção" por nota', async () => {
    const { readFileSync } = await import('node:fs');
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/for \(const note of cardExceptions\(c\.id\)\)/);
    expect(main).toMatch(/textNode\('b', 'Exceção:'\)/);
  });
});
