// npm run playtest [-- --race]: servidor novo por partida. --race mede só as corridas reais.
// PLAYTEST_SECONDS limita cada RACE; PLAYTEST_JSON e PLAYTEST_REPORT são os caminhos dos artefatos.
import { writeFileSync } from 'node:fs';
import { availableParallelism, cpus, release, totalmem } from 'node:os';
import { matchRules } from '@septower/shared';
import { makePlan, playtestFailures, STAFF_TICK_BUDGET_MS } from './acceptance.js';
import { runPlaytest, type PlaytestResult } from './playtest.js';
import { probeSpike, type SpikeProbe } from './spike.js';

const raceSeconds = Number(process.env.PLAYTEST_SECONDS ?? 180);
const raceOnly = process.argv.slice(2).includes('--race');
const plan = makePlan(raceSeconds, raceOnly);
const cpu = cpus();
const environment = {
  node: process.version, platform: process.platform, release: release(), arch: process.arch,
  cpuModel: cpu[0]?.model ?? null, logicalCpus: cpu.length, availableCpus: availableParallelism(), memoryBytes: totalmem(),
};
const failures: { label: string; seed?: number; reasons: string[] }[] = [];

// Sonda primeiro, com o processo ainda frio: o primeiro Match.step() do processo e o suspeito do pico.
const spikes: SpikeProbe[] = [];
if (!raceOnly) {
  for (const label of ['1a partida do processo (fria)', '2a partida do processo (quente)']) {
    try { spikes.push(await probeSpike(label, 'PLENO', 'datacenter', 20, 5)); }
    catch (e) { failures.push({ label, reasons: [String(e)] }); }
  }
}

const results: PlaytestResult[] = [];
for (const o of plan) {
  const label = `${o.mode}/${o.difficulty}/${o.theme}`;
  try {
    const r = await runPlaytest(o);
    results.push(r);
    const reasons = playtestFailures(r);
    if (reasons.length) failures.push({ label, seed: o.seed, reasons });
    console.error(`${label} seed=${o.seed}: ${reasons.join('; ') || 'OK'} (${r.wallSeconds.toFixed(1)} s, p99=${r.tick.p99} ms, droppedTicks=${r.tick.droppedTicks})`);
  } catch (e) {
    failures.push({ label, seed: o.seed, reasons: [String(e)] });
    console.error(`${label} seed=${o.seed}: ${e}`);
  }
}
if (raceOnly && results.length !== 4) failures.push({ label: 'matriz RACE', reasons: [`${results.length}/4 cenários medidos`] });

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const ms = (v: number) => Number.isFinite(v) ? v.toFixed(3) : 'n/d';
const md: string[] = [];
const passed = failures.length === 0;
md.push(`# Playtest — ${passed ? 'APROVADO' : 'REPROVADO'}`, '');
md.push(`Gerado por \`npm run playtest${raceOnly ? ' -- --race' : ''}\` em ${new Date().toISOString()}; PLAYTEST_SECONDS=${raceSeconds}. Cenários medidos: ${results.length}/${plan.length}.`, '');
md.push(`Node ${environment.node}; ${environment.platform} ${environment.release} ${environment.arch}; ${environment.cpuModel ?? 'CPU não informada'}; CPUs lógicas/disponíveis: ${environment.logicalCpus}/${environment.availableCpus}; RAM visível: ${(environment.memoryBytes / 2 ** 30).toFixed(1)} GiB.`, '');
md.push(`RACE/STAFF real: 7 vagas ativas e p99 completo ≤ 1000/120 ms (${STAFF_TICK_BUDGET_MS} ms), sem arredondar. P99 usa a janela final de passos ativos; droppedTicks conta todo o cenário (start → results ou teto), não só a janela.`, '');
for (const f of failures) md.push(`- **${f.label}**${f.seed === undefined ? '' : ` (seed ${f.seed})`}: ${f.reasons.join('; ')}`);
md.push('', '| partida | seed | meta | results | vencedor | arena/humanos/bots | ativos antes da vitória (mín–máx) | parede s | tick da arena | p99 bots / física / completo ms | amostras / ticks medidos | droppedTicks |');
md.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of results) {
  const goal = r.options.mode !== 'RACE' ? '-' : r.options.devGoalHeight === undefined ? `${matchRules('RACE', r.options.difficulty).goalHeight} m` : `${r.options.devGoalHeight} m (dev)`;
  const { arenas, humans, bots, minActiveSeats, peakActiveSeats } = r.load;
  md.push(`| ${r.label} | ${r.options.seed} | ${goal} | ${r.reachedResults ? 'sim' : 'NÃO'} | ${r.winner ?? '-'} | ${arenas}/${humans}/${bots} | ${minActiveSeats ?? 'n/d'}–${peakActiveSeats} | ${r.wallSeconds.toFixed(1)} | ${r.matchTicks} | ${ms(r.tick.botP99Ms)} / ${ms(r.tick.physicsP99Ms)} / ${r.tick.p99} | ${r.tick.window} / ${r.tick.count} | ${r.tick.droppedTicks} |`);
}
md.push('', '| partida | tick p50 / max ms | snapshot B med / max | msgs/s arena | B/s arena | erros | bad_target | desconexoes | NaN | excecoes |');
md.push('|---|---|---|---|---|---|---|---|---|---|');
for (const r of results) {
  const err = Object.entries(r.errors).map(([k, v]) => `${k}=${v}`).join(' ') || '0';
  md.push(`| ${r.label} | ${ms(r.tick.p50)} / ${ms(r.tick.max)} | ${r.arena.snapshotBytesAvg} / ${r.arena.snapshotBytesMax} | ${r.arena.msgsPerSec} | ${r.arena.bytesPerSec} | ${err} | ${r.badTarget} | ${r.disconnects.length} | ${r.nanFields} | ${r.exceptions.length} |`);
}
md.push('');
for (const r of results) {
  md.push(`### ${r.label}${r.options.devGoalHeight ? ` (meta dev ${r.options.devGoalHeight} m)` : ''}`, '');
  md.push(`seed ${r.options.seed}, humanos ${r.options.humans.join(' + ')}, dark mandados pelos humanos ${r.humanDarkSent} (alvo que saiu antes do comando: ${r.staleBadTarget}), GC ${r.gc.count}x (max ${r.gc.maxMs} ms), subidas do max do tick: ${r.maxJumps.map((j) => `${j.maxMs} ms no tick ${j.matchTick} (GC perto: ${j.gcNear ?? 'nenhum'}, magias antes: ${j.magicSoFar})`).join('; ') || '-'}`, '');
  md.push('| vaga | quem | personagem | altura final m | altura max m | finished | eliminado | vidas | pousadas | perdidos | casts (L/D) | hits | no escudo | recebidas | travado | travado por inimigo |');
  md.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const s of r.seats) {
    md.push(`| ${s.matchIndex} | ${s.bot ? 'bot' : s.name} | ${s.character} | ${s.height} | ${s.maxHeight} | ${s.finished} | ${s.eliminated} | ${s.lives ?? 'inf'} | ${s.landed} | ${s.lostBlocks} | ${s.casts} (${s.castsLight}/${s.castsDark}) | ${s.hits} | ${s.blockedByShield} | ${s.hitsTaken} | ${pct(s.lockedShare)} | ${pct(s.enemyLockedShare)} |`);
  }
  md.push('');
}
if (spikes.length) {
  md.push('### Sonda do pico (Match.step direto, tick a tick)', '');
  md.push('| sonda | initPhysics ms | new Match ms | 1o step ms | p50 | p99 | max | 1a magia no tick | ticks >= 5 ms (tick:ms:GC ms) |');
  md.push('|---|---|---|---|---|---|---|---|---|');
  for (const s of spikes) {
    md.push(`| ${s.label} | ${s.initPhysicsMs} | ${s.constructMs} | ${s.firstStepMs} | ${s.p50} | ${s.p99} | ${s.max} | ${s.firstCastTick ?? '-'} | ${s.slow.map((x) => `${x.tick}:${x.ms}:${x.gcOverlapMs}`).join(' ') || '-'} |`);
  }
}
const text = md.join('\n') + '\n';
if (process.env.PLAYTEST_JSON) writeFileSync(process.env.PLAYTEST_JSON, JSON.stringify({ results, spikes, environment, passed, failures, staffTickBudgetMs: STAFF_TICK_BUDGET_MS }, null, 1));
if (process.env.PLAYTEST_REPORT) writeFileSync(process.env.PLAYTEST_REPORT, text);
console.log(text);
if (!passed) process.exitCode = 1;
