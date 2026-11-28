// KPIs de "sensacao" por partida + veredito contra as metas da auditoria
// (reports/septower-gameplay-audit.md, secao 1). KPI sem meta na auditoria sai como `info`.
import type { CharacterId } from '@septower/shared';
import type { SimResult } from './sim.js';

// `warn`: medida so consultiva (nunca reprova). O p99 do tick depende da carga do host, entao nao e gate.
export type Verdict = 'pass' | 'fail' | 'warn' | 'info' | 'n/a';
export interface Kpi { id: string; value: number | null; target: string; verdict: Verdict }

const within = (v: number | null, lo: number, hi: number): Verdict => (v === null ? 'fail' : v >= lo && v <= hi ? 'pass' : 'fail');
const atMost = (v: number, hi: number): Verdict => (v <= hi ? 'pass' : 'fail');
const atLeast = (v: number, lo: number): Verdict => (v >= lo ? 'pass' : 'fail');

/** Metas da auditoria (secao 1). Mudou la, muda aqui. */
export const TARGETS = {
  matchSeconds: [60, 180] as const,
  lossPct: 25,
  castsPerPlayer: 2,
  zeroCastPct: 0,
  lockedPct: 25,
  latencyMs: 50,
  tickP99Ms25D: 4,
  tickP99Ms3D: 1000 / 120,
  winRatio: [0.5, 1.5] as const,
};

export function runKpis(r: SimResult): Kpi[] {
  const n = r.seats.length || 1;
  const spawned = r.seats.reduce((a, s) => a + s.spawned, 0);
  const lost = r.seats.reduce((a, s) => a + s.lostBlocks, 0);
  const casts = r.seats.reduce((a, s) => a + s.casts, 0);
  const lossPct = spawned ? +(100 * lost / spawned).toFixed(1) : 0;
  const cpp = +(casts / n).toFixed(2);
  const zero = +(100 * r.seats.filter((s) => s.casts === 0).length / n).toFixed(1);
  const locked = +(100 * Math.max(0, ...r.seats.map((s) => s.lockedShare))).toFixed(1);
  const survivals = r.seats.map((s) => s.eliminatedAtS ?? r.matchSeconds);
  const meanSurvival = +(survivals.reduce((a, b) => a + b, 0) / n).toFixed(1);
  const tickBar = r.options.difficulty === 'INTERN' || r.options.difficulty === 'PLENO' ? TARGETS.tickP99Ms25D : TARGETS.tickP99Ms3D;
  const [lo, hi] = TARGETS.matchSeconds;
  const errs = Object.values(r.errors).reduce((a, b) => a + b, 0) + r.exceptions.length;
  return [
    { id: 'ended', value: r.reachedResults ? 1 : 0, target: '1 (results)', verdict: r.reachedResults ? 'pass' : 'fail' },
    { id: 'matchSeconds', value: r.matchSeconds, target: `${lo}..${hi} s`, verdict: within(r.matchSeconds, lo, hi) },
    { id: 'raceFinishS', value: r.raceFinishS, target: `${lo}..${hi} s`, verdict: r.options.mode === 'RACE' ? within(r.raceFinishS, lo, hi) : 'n/a' },
    { id: 'survivalS', value: meanSurvival, target: `${lo}..${hi} s`, verdict: r.options.mode === 'SURVIVAL' ? within(meanSurvival, lo, hi) : 'n/a' },
    { id: 'lossPct', value: lossPct, target: `<= ${TARGETS.lossPct}%`, verdict: atMost(lossPct, TARGETS.lossPct) },
    { id: 'castsPerPlayer', value: cpp, target: `>= ${TARGETS.castsPerPlayer}`, verdict: atLeast(cpp, TARGETS.castsPerPlayer) },
    { id: 'zeroCastPct', value: zero, target: `${TARGETS.zeroCastPct}%`, verdict: atMost(zero, TARGETS.zeroCastPct) },
    { id: 'leadChangingHits', value: r.leadChangingHits, target: 'sem meta', verdict: 'info' },
    { id: 'comebacks', value: r.comebacks, target: 'sem meta', verdict: 'info' },
    { id: 'leadChanges', value: r.leadChanges, target: 'sem meta', verdict: 'info' },
    { id: 'lockedMaxPct', value: locked, target: `<= ${TARGETS.lockedPct}%`, verdict: atMost(locked, TARGETS.lockedPct) },
    { id: 'latencyP50Ms', value: r.latencyMs.p50, target: `<= ${TARGETS.latencyMs} ms (confirmados)`, verdict: r.latencyMs.n ? atMost(r.latencyMs.p50, TARGETS.latencyMs) : 'fail' },
    { id: 'latencyP99Ms', value: r.latencyMs.p99, target: `<= ${TARGETS.latencyMs} ms (confirmados)`, verdict: r.latencyMs.n ? atMost(r.latencyMs.p99, TARGETS.latencyMs) : 'fail' },
    // Consultivo: host carregado (CI, matriz em paralelo) estoura o p99 sem defeito no jogo. Gate de perf e o staff-perf.test.
    // Cobertura da latencia: p50/p99 acima valem so para os passos confirmados; parede e colisao tambem expiram.
    { id: 'latencyConfirmedPct', value: r.latencyMs.n + (r.latencyMs.expired ?? 0) ? +(100 * r.latencyMs.n / (r.latencyMs.n + (r.latencyMs.expired ?? 0))).toFixed(1) : null, target: 'sem meta', verdict: 'info' },
    // Toques dados com a vaga travada (trava, status-modal): o jogo descarta por regra, nao e latencia.
    { id: 'latencyLockedTaps', value: r.latencyMs.locked ?? 0, target: 'sem meta', verdict: 'info' },
    { id: 'tickP99Ms', value: r.tickP99Ms, target: `< ${tickBar.toFixed(2)} ms (consultivo)`, verdict: r.tickP99Ms < tickBar ? 'pass' : 'warn' },
    { id: 'errors', value: errs, target: '0', verdict: errs === 0 ? 'pass' : 'fail' },
  ];
}

/** Vitorias por personagem / vitorias esperadas (soma de 1/vagas por aparicao). Meta 0,5x..1,5x. */
export function winRatios(rs: SimResult[]): { character: CharacterId; played: number; wins: number; ratio: number; verdict: Verdict }[] {
  const m = new Map<CharacterId, { played: number; wins: number; expected: number }>();
  for (const r of rs) {
    if (!r.reachedResults) continue;
    for (const s of r.seats) {
      if (!s.character) continue;
      const x = m.get(s.character) ?? { played: 0, wins: 0, expected: 0 };
      x.played++;
      x.expected += 1 / r.seats.length;
      if (r.winner === s.matchIndex) x.wins++;
      m.set(s.character, x);
    }
  }
  const [lo, hi] = TARGETS.winRatio;
  return [...m].map(([character, x]) => {
    const ratio = x.expected ? +(x.wins / x.expected).toFixed(2) : 0;
    return { character, played: x.played, wins: x.wins, ratio, verdict: ratio >= lo && ratio <= hi ? 'pass' : 'fail' as Verdict };
  }).sort((a, b) => b.ratio - a.ratio);
}

const cell = (k: Kpi) => (k.value === null ? '-' : String(k.value)) + (k.verdict === 'fail' ? ' ❌' : k.verdict === 'pass' ? ' ✅' : k.verdict === 'warn' ? ' ⚠️' : '');

export function markdown(rs: SimResult[]): string {
  if (rs.length === 0) return '(nenhuma partida)';
  const ids = runKpis(rs[0]!).map((k) => k.id);
  const out = [`| run | ${ids.join(' | ')} |`, `|---|${ids.map(() => '---').join('|')}|`];
  out.push(`| meta | ${runKpis(rs[0]!).map((k) => k.target).join(' | ')} |`);
  for (const r of rs) out.push(`| ${r.label} | ${runKpis(r).map(cell).join(' | ')} |`);
  const tally = ids.map((id) => {
    const ks = rs.map((r) => runKpis(r).find((k) => k.id === id)!).filter((k) => k.verdict === 'pass' || k.verdict === 'fail' || k.verdict === 'warn');
    return ks.length ? `${ks.filter((k) => k.verdict === 'pass').length}/${ks.length}` : '-';
  });
  out.push(`| **pass** | ${tally.join(' | ')} |`);
  out.push('', '| personagem | jogou | venceu | razão vs média | veredito |', '|---|---|---|---|---|');
  for (const w of winRatios(rs)) out.push(`| ${w.character} | ${w.played} | ${w.wins} | ${w.ratio} | ${w.verdict} |`);
  return out.join('\n');
}
