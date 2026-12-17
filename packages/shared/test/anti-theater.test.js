import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
const script = join(import.meta.dirname, '../../../scripts/anti-theater.mjs');
// As marcas sao montadas por partes para este arquivo nao reprovar a si mesmo.
const P = 'place' + 'holder';
const scan = (file, body) => {
    const dir = mkdtempSync(join(tmpdir(), 'theater-'));
    writeFileSync(join(dir, file), body);
    const r = spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
    rmSync(dir, { recursive: true });
    return r.status;
};
describe('anti-theater (review #22)', () => {
    it('aceita o atributo HTML de dica', () => {
        expect(scan('a.html', `<input ${P}="Seu nome">`)).toBe(0);
        expect(scan('a.ts', `el.innerHTML = '<input ${P} = "x">';`)).toBe(0);
    });
    it('reprova a palavra solta, as 3 marcas em maiusculas e o sorteio nao deterministico', () => {
        expect(scan('a.ts', `// ${P} ate o B1`)).toBe(1);
        expect(scan('a.html', `<input ${P}="x"> <!-- ${P} -->`)).toBe(1);
        expect(scan('a.ts', `// ${'TO' + 'DO'} depois`)).toBe(1);
        expect(scan('a.ts', `// ${'FIX' + 'ME'}`)).toBe(1);
        expect(scan('a.ts', `// ${'XX' + 'X'}`)).toBe(1);
        expect(scan('a.ts', `const r = ${'Math.ran' + 'dom('});`)).toBe(1);
    });
});
