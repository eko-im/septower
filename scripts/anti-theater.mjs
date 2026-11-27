// Falha (exit 1) se achar marcas de codigo de mentira em packages/ ou apps/.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// TODO/FIXME so em maiusculas: "todo" e palavra comum em pt-BR.
const BAD_CASE = /\b(TODO|FIXME|XXX)\b|Math\.random\(/;
const BAD_ANY = /\b(not implemented|placeholder)\b/i;
const BAD = { test: (l) => BAD_CASE.test(l) || BAD_ANY.test(l) };
const roots = ['packages', 'apps'];
const hits = [];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    if (f === 'node_modules' || f === 'dist') continue;
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx|js|mjs|html)$/.test(f)) {
      readFileSync(p, 'utf8').split('\n').forEach((l, i) => { if (BAD.test(l)) hits.push(`${p}:${i + 1}: ${l.trim()}`); });
    }
  }
};
roots.forEach(walk);
if (hits.length) {
  console.error(`anti-theater: ${hits.length} achado(s)\n${hits.join('\n')}`);
  process.exit(1);
}
console.log('anti-theater: limpo');
