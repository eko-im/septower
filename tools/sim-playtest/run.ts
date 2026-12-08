// npm run playtest:sim -- [--seats=3,5,7] [--modes=RACE,SURVIVAL,PUZZLE] [--difficulties=INTERN,PLENO,STAFF]
//   [--episodes=1,2,3,4] [--seeds=1] [--seed-base=0] [--concurrency=3] [--max-seconds=240] [--no-cast] [--series]
//   [--out=/tmp/sim-playtest] [--help]
// Cada partida roda num processo filho (servidor proprio), para o p99 do tick de uma nao entrar na outra.
// Concorrencia > 1 ainda divide CPU do host: o p99 so vale como numero limpo com --concurrency=1.
// Seeds (#100): cada partida usa matchSeed(modo, dificuldade, episodio, vagas, s, --seed-base) de matrix.ts, um hash
// estavel. A mesma celula tem a mesma seed numa varredura parcial e na matriz completa, em qualquer ordem, entao
// rodadas de recorte diferente comparam celula a celula. Rodadas feitas antes desta troca (seed = 1000*s + contador
// da matriz) nao comparam com as de agora. Formato dos arquivos de saida: sem mudanca.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EPISODES, SERIES_BREAK_SECONDS, type DifficultyId, type EpisodeId, type ModeId } from '@septower/shared';
import { gameJson, markdown, runKpis, sessionKpis, winRatios } from './kpi.js';
import { planRuns } from './matrix.js';
import { runSim, type SimOptions, type SimResult } from './sim.js';

const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const list = (k: string, d: string) => arg(k, d).split(',').filter(Boolean);

if (process.argv.includes('--one')) {
  const o = JSON.parse(arg('one', '{}').replace(/^'|'$/g, '')) as SimOptions;
  const r = await runSim(o);
  process.stdout.write(`\nRESULT ${JSON.stringify(r)}\n`);
  process.exit(0);
}

if (process.argv.includes('--help')) {
  process.stdout.write(`npm run playtest:sim -- [opcoes]
  --seats=3,5,7  --modes=RACE,SURVIVAL,PUZZLE  --difficulties=INTERN,PLENO,STAFF  --episodes=1,2,3,4
  --seeds=1        indices de seed (lista, ex. 1,2,3); cada partida usa um hash de
                   (modo, dificuldade, episodio, vagas, s, seed base): a mesma celula tem a mesma seed
                   numa varredura parcial e na matriz completa, em qualquer ordem
  --seed-base=0    troca o conjunto inteiro de seeds sem mudar a matriz
  --concurrency=3  --max-seconds=240  --no-cast  --series  --out=/tmp/sim-playtest
`);
  process.exit(0);
}

const maxSeconds = Number(arg('max-seconds', '240'));
const noCast = process.argv.includes('--no-cast');
// R10 --series: 1 run por sessao, a serie do lobby (ep. 1..4 + intervalos) num start so; teto = 4 partidas + intervalos.
const series = process.argv.includes('--series');
const runs: SimOptions[] = planRuns({
  seeds: list('seeds', '1').map(Number),
  modes: list('modes', 'RACE,SURVIVAL,PUZZLE') as ModeId[],
  difficulties: list('difficulties', 'INTERN,PLENO,STAFF') as DifficultyId[],
  episodes: list('episodes', Object.keys(EPISODES).join(',')).map(Number) as EpisodeId[],
  seats: list('seats', '3,5,7').map(Number) as (3 | 5 | 7)[],
  maxSeconds,
  seedBase: Number(arg('seed-base', '0')),
  noCast,
  ...(series ? { series: { breakSeconds: SERIES_BREAK_SECONDS } } : {}),
});

const self = fileURLToPath(import.meta.url);
function child(o: SimOptions): Promise<SimResult> {
  return new Promise((ok, ko) => {
    const p = spawn(process.execPath, ['--import', 'tsx', self, '--one', `--one=${JSON.stringify(o)}`], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    // Filho pendurado nao trava a matriz: mata depois do teto da partida + 60 s.
    const kill = setTimeout(() => p.kill('SIGKILL'), ((o.maxSeconds ?? 240) + 60) * 1000);
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', (code) => {
      clearTimeout(kill);
      const line = out.split('\n').find((l) => l.startsWith('RESULT '));
      if (line) ok(JSON.parse(line.slice(7)) as SimResult); else ko(new Error(`filho saiu ${code} sem RESULT: ${JSON.stringify(o)}`));
    });
  });
}

const concurrency = Math.max(1, Number(arg('concurrency', '3')));
const results: SimResult[] = new Array(runs.length);
let next = 0;
const t0 = Date.now();
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (next < runs.length) {
    const i = next++;
    results[i] = await child(runs[i]!);
    const fails = runKpis(results[i]!).filter((k) => k.verdict === 'fail').map((k) => k.id);
    const r = results[i]!;
    console.log(`[${i + 1}/${runs.length}] ${r.label} ${series ? `serie ${r.seriesSeconds}s ep=${r.seriesEpisodes}` : `${r.matchSeconds}s fail=${fails.join(',') || '-'}`}`);
  }
}));

const outDir = arg('out', '/tmp/sim-playtest');
mkdirSync(outDir, { recursive: true });
if (series) {
  // Os KPIs por partida nao se aplicam a um run que junta 4 partidas: aqui so a duracao da serie.
  const rows = results.map((r) => ({ session: r.options.session, seriesSeconds: r.seriesSeconds ?? null, episodes: r.seriesEpisodes ?? 0, episodeSeconds: r.seriesEpisodeSeconds ?? [] }));
  writeFileSync(join(outDir, 'sim-series.json'), JSON.stringify({ concurrency, wallSeconds: Math.round((Date.now() - t0) / 1000), breakSeconds: SERIES_BREAK_SECONDS, rows }, null, 1));
  console.log(`saida: ${join(outDir, 'sim-series.json')}`);
  process.exit(0);
}
const summary = { concurrency, wallSeconds: Math.round((Date.now() - t0) / 1000), runs: results.map((r) => ({ ...r, kpis: runKpis(r) })), sessions: sessionKpis(results), winRatios: winRatios(results) };
writeFileSync(join(outDir, 'sim-playtest.json'), JSON.stringify(summary, null, 1));
// #91: sem campos de parede; duas rodadas com as mesmas opcoes dao o mesmo arquivo byte a byte (compare com `cmp`).
writeFileSync(join(outDir, 'sim-playtest.game.json'), gameJson(summary));
const md = `# playtest simulado (bots com jeito de gente, NAO humanos)\n\nconcorrencia ${concurrency}, ${runs.length} partidas, ${summary.wallSeconds} s de parede\n\n${markdown(results)}\n`;
writeFileSync(join(outDir, 'sim-playtest.md'), md);
console.log(md);
console.log(`saida: ${join(outDir, 'sim-playtest.json')}, .game.json (sem parede, #91) e .md`);
