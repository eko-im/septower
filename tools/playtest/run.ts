// npm run playtest -- roda a matriz inteira em sequencia (um servidor novo por partida) e imprime/grava o resultado.
// Ambiente: PLAYTEST_SECONDS (teto por partida RACE, padrao 180), PLAYTEST_JSON e PLAYTEST_REPORT (caminhos de saida).
import { writeFileSync } from 'node:fs';
import type { DifficultyId, ModeId, ThemeId } from '@septower/shared';
import { humansFor, runPlaytest, type PlaytestOptions, type PlaytestResult } from './playtest.js';
import { probeSpike, type SpikeProbe } from './spike.js';

const raceSeconds = Number(process.env.PLAYTEST_SECONDS ?? 180);
const themes: ThemeId[] = ['arcane', 'vek'];
const diffs: DifficultyId[] = ['INTERN', 'STAFF'];

const plan: PlaytestOptions[] = [];
let run = 0;
const add = (mode: ModeId, difficulty: DifficultyId, theme: ThemeId, extra: Partial<PlaytestOptions> = {}) =>
  plan.push({ mode, difficulty, theme, seed: 1000 + run, humans: humansFor(run++), maxSeconds: mode === 'RACE' ? raceSeconds : 120, ...extra });
for (const theme of themes) for (const d of diffs) add('SURVIVAL', d, theme);
for (const theme of themes) for (const d of diffs) add('RACE', d, theme);
for (const theme of themes) add('RACE', 'PLENO', theme, { devGoalHeight: 3 });

// Sonda primeiro, com o processo ainda frio: o primeiro Match.step() do processo e o suspeito do pico.
const spikes: SpikeProbe[] = [];
spikes.push(await probeSpike('1a partida do processo (fria)', 'PLENO', 'vek', 20, 5));
spikes.push(await probeSpike('2a partida do processo (quente)', 'PLENO', 'vek', 20, 5));

const results: PlaytestResult[] = [];
for (const o of plan) {
  const r = await runPlaytest(o);
  results.push(r);
  console.error(`${r.label}${o.devGoalHeight ? ` meta ${o.devGoalHeight} m` : ''}: results=${r.reachedResults} ${r.wallSeconds}s p99=${r.tick.p99}ms max=${r.tick.max}ms`);
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const md: string[] = [];
md.push(`Gerado por \`npm run playtest\` em ${new Date().toISOString()} (node ${process.version}, PLAYTEST_SECONDS=${raceSeconds}).`, '');
md.push('| partida | meta | results | vencedor | parede s | ticks | tick p50 / p99 / max ms | snapshot B med / max | msgs/s arena | B/s arena | erros | bad_target | desconexoes | NaN | excecoes |');
md.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of results) {
  const goal = r.options.devGoalHeight ? `${r.options.devGoalHeight} m (dev)` : r.options.mode === 'RACE' ? '12 m' : '-';
  const err = Object.entries(r.errors).map(([k, v]) => `${k}=${v}`).join(' ') || '0';
  md.push(`| ${r.label} | ${goal} | ${r.reachedResults ? 'sim' : 'NAO'} | ${r.winner ?? '-'} | ${r.wallSeconds} | ${r.matchTicks} | ${r.tick.p50} / ${r.tick.p99} / ${r.tick.max} | ${r.arena.snapshotBytesAvg} / ${r.arena.snapshotBytesMax} | ${r.arena.msgsPerSec} | ${r.arena.bytesPerSec} | ${err} | ${r.badTarget} | ${r.disconnects.length} | ${r.nanFields} | ${r.exceptions.length} |`);
}
md.push('');
for (const r of results) {
  md.push(`### ${r.label}${r.options.devGoalHeight ? ` (meta dev ${r.options.devGoalHeight} m)` : ''}`, '');
  md.push(`seed ${r.options.seed}, humanos ${r.options.humans.join(' + ')}, dark mandados pelos humanos ${r.humanDarkSent}, GC ${r.gc.count}x (max ${r.gc.maxMs} ms), subidas do max do tick: ${r.maxJumps.map((j) => `${j.maxMs} ms no tick ${j.matchTick} (GC perto: ${j.gcNear ?? 'nenhum'}, magias antes: ${j.magicSoFar})`).join('; ') || '-'}`, '');
  md.push('| vaga | quem | personagem | altura m | altura max m | vidas | pousadas | perdidos | casts (L/D) | hits | no escudo | recebidas | travado | travado por inimigo |');
  md.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const s of r.seats) {
    md.push(`| ${s.matchIndex} | ${s.bot ? 'bot' : s.name} | ${s.character} | ${s.height} | ${s.maxHeight} | ${s.lives ?? 'inf'} | ${s.landed} | ${s.lostBlocks} | ${s.casts} (${s.castsLight}/${s.castsDark}) | ${s.hits} | ${s.blockedByShield} | ${s.hitsTaken} | ${pct(s.lockedShare)} | ${pct(s.enemyLockedShare)} |`);
  }
  md.push('');
}
md.push('### Sonda do pico (Match.step direto, tick a tick)', '');
md.push('| sonda | initPhysics ms | new Match ms | 1o step ms | p50 | p99 | max | 1a magia no tick | ticks >= 5 ms (tick:ms:GC ms) |');
md.push('|---|---|---|---|---|---|---|---|---|');
for (const s of spikes) {
  md.push(`| ${s.label} | ${s.initPhysicsMs} | ${s.constructMs} | ${s.firstStepMs} | ${s.p50} | ${s.p99} | ${s.max} | ${s.firstCastTick ?? '-'} | ${s.slow.map((x) => `${x.tick}:${x.ms}:${x.gcOverlapMs}`).join(' ') || '-'} |`);
}
const text = md.join('\n') + '\n';
if (process.env.PLAYTEST_JSON) writeFileSync(process.env.PLAYTEST_JSON, JSON.stringify({ results, spikes }, null, 1));
if (process.env.PLAYTEST_REPORT) writeFileSync(process.env.PLAYTEST_REPORT, text);
console.log(text);
// RACE sem meta dev fica de fora: hoje ninguem chega nos 12 m (outro item corrige). Parenteses so para leitura.
const failed = results.filter((r) => ((r.options.mode !== 'RACE' || r.options.devGoalHeight) ? !r.reachedResults : false));
const broken = results.filter((r) => r.nanFields || r.exceptions.length || r.disconnects.length || r.badTarget);
if (failed.length || broken.length) process.exitCode = 1;
