// Anti-theater do pixel-diff da arena: o CI compara contra PNG commitados, nunca contra o que ele mesmo gerou.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ROSTER } from '../../../packages/shared/src/roster.js';
import { DEMO_CASTS, FIXTURE, recast } from '../src/demo.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const shots = fileURLToPath(new URL('../scripts/shots.mjs', import.meta.url));
const SCENES = ['lobby', 'match-7', 'magic-hit', 'results', 'match-7-datacenter'];

/** Passos do job arena-shots no ci.yml (do cabecalho do job ate o proximo job ou o fim). */
function arenaJob(): string {
  const yml = readFileSync(new URL('../../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const m = /^ {2}arena-shots:\n([\s\S]*?)(?=^ {2}\S|(?![\s\S]))/m.exec(yml);
  expect(m, 'job arena-shots no ci.yml').not.toBeNull();
  return m![1]!;
}

describe('pixel-diff da arena sem teatro', () => {
  it('as 5 referencias sao arquivos versionados no git', () => {
    const r = spawnSync('git', ['ls-files', '--error-unmatch', ...SCENES.map((s) => `apps/arena/test/shots/${s}.png`)], { cwd: root, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    for (const s of SCENES) expect(existsSync(new URL(`./shots/${s}.png`, import.meta.url)), s).toBe(true);
  });

  it('o job do CI roda shots.mjs sem --update e sem afrouxar o limite', () => {
    const job = arenaJob();
    expect(job).toMatch(/node apps\/arena\/scripts\/shots\.mjs/);
    expect(job).not.toMatch(/--update|--max-diff/);
  });

  it('shots.mjs recusa --update quando CI esta definido (antes de abrir o navegador)', () => {
    const r = spawnSync(process.execPath, [shots, '--update', '--out', '/tmp/septower-guard'], {
      env: { ...process.env, CI: 'true', PLAYWRIGHT: '/nao/existe/playwright.js' },
      encoding: 'utf8',
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/--update recusado no CI/);
  });

  it('limites de leitura na TV nao afrouxam: cubo 24 px (1080p) e 16 px (720p), nome 28 px, Iniciar na tela', () => {
    const src = readFileSync(shots, 'utf8');
    expect(src).toMatch(/match\.cubePx < 24\)/);
    expect(src).toMatch(/hd\.cubePx < 16\)/);
    expect(src).toMatch(/match\.nameFontPx < 28\)/);
    expect(src).toMatch(/hd\.nameFontPx < 28\)/);
    expect(src).toMatch(/setViewportSize\(\{ width: 1280, height: 720 \}\)/);
    expect(src).toMatch(/!hd\.start\?\.inView/);
  });

  it('as 5 cenas juntas sentam os 24 bonecos: a fixture (match-7, magic-hit) e as escalacoes b, c e d', () => {
    const src = readFileSync(shots, 'utf8');
    expect(src).toMatch(/scene\('match-7-datacenter', '[^']*cast=b/);
    expect(src).toMatch(/scene\('lobby', '[^']*cast=c/);
    expect(src).toMatch(/scene\('results', '[^']*cast=d/);
    const seated = [FIXTURE, ...['b', 'c', 'd'].map((k) => recast(FIXTURE, DEMO_CASTS[k]!))].flatMap((f) => f.seats.map((s) => s.character));
    expect(new Set(seated)).toEqual(new Set(ROSTER.map((c) => c.id)));
  });
});
