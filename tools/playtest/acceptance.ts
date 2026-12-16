import { ROSTER, matchRules, type DifficultyId, type ModeId, type ThemeId } from '@septower/shared';
import type { PlaytestOptions, PlaytestResult, SeatReport } from './playtest.js';

export const STAFF_TICK_BUDGET_MS = 1000 / 120;

export function makePlan(raceSeconds: number, raceOnly: boolean): PlaytestOptions[] {
  const themes = ['arcane', 'datacenter'] as const;
  const difficulties = ['INTERN', 'STAFF'] as const;
  const plan: PlaytestOptions[] = [];
  const add = (mode: ModeId, difficulty: DifficultyId, theme: ThemeId, devGoalHeight?: number) => {
    const i = plan.length;
    plan.push({
      mode, difficulty, theme, seed: 1000 + i,
      humans: [ROSTER[(2 * i) % ROSTER.length]!.id, ROSTER[(2 * i + 1) % ROSTER.length]!.id],
      maxSeconds: mode === 'RACE' ? raceSeconds : 120,
      ...(devGoalHeight === undefined ? {} : { devGoalHeight }),
    });
  };
  for (const theme of themes) for (const d of difficulties) add('SURVIVAL', d, theme);
  for (const theme of themes) for (const d of difficulties) add('RACE', d, theme);
  for (const theme of themes) add('RACE', 'PLENO', theme, 3);
  // O índice no plano completo fixa seed e elenco mesmo quando as outras partidas não rodam.
  return raceOnly ? plan.filter((o) => o.mode === 'RACE' && o.devGoalHeight === undefined) : plan;
}

type Evidence = Pick<PlaytestResult, 'winner' | 'reachedResults' | 'load' | 'tick' | 'errors' | 'nanFields' | 'exceptions' | 'disconnects' | 'badTarget'> & {
  options: Pick<PlaytestOptions, 'mode' | 'difficulty' | 'devGoalHeight'>;
  seats: Pick<SeatReport, 'matchIndex' | 'height' | 'finished' | 'eliminated'>[];
};

export function playtestFailures(r: Evidence): string[] {
  const problems: string[] = [];
  if (!r.reachedResults) problems.push('sem results dentro do teto');
  else if (r.options.mode === 'RACE') {
    const goal = r.options.devGoalHeight ?? matchRules('RACE', r.options.difficulty).goalHeight;
    const row = r.seats.find((s) => s.matchIndex === r.winner);
    if (r.winner === null) problems.push('RACE sem vencedor');
    else if (!row) problems.push(`vencedor ${r.winner} sem linha final em results`);
    else if (!row.finished || row.eliminated || !Number.isFinite(row.height) || row.height < goal) {
      problems.push(`vencedor ${r.winner}: finished=${row.finished}, eliminado=${row.eliminated}, altura final=${row.height} m (meta ${goal} m)`);
    }
  }
  const t = r.tick;
  if (!Number.isSafeInteger(t.window) || t.window < 1 || !Number.isSafeInteger(t.count) || t.count < t.window) {
    problems.push(`janela de amostras inválida: ${t.window}/${t.count}`);
  }
  if (![t.botP99Ms, t.physicsP99Ms, t.p99].every((v) => Number.isFinite(v) && v >= 0)) problems.push('p99 ausente ou inválido');
  if (!Number.isSafeInteger(t.droppedTicks) || t.droppedTicks < 0) problems.push(`droppedTicks inválido: ${t.droppedTicks}`);
  if (r.options.mode === 'RACE' && r.options.difficulty === 'STAFF' && r.options.devGoalHeight === undefined) {
    const { arenas, humans, bots, minActiveSeats, peakActiveSeats } = r.load;
    if (arenas !== 1 || humans !== 2 || bots !== 5 || r.seats.length !== 7 || minActiveSeats !== 7 || peakActiveSeats !== 7) {
      problems.push(`carga STAFF inválida: ${arenas} arena, ${humans} humanos, ${bots} bots, ${r.seats.length} vagas finais, ${minActiveSeats ?? 'n/d'}–${peakActiveSeats} ativas antes da vitória`);
    }
    if (t.p99 > STAFF_TICK_BUDGET_MS) problems.push(`p99 completo ${t.p99} ms > ${STAFF_TICK_BUDGET_MS} ms`);
  }
  for (const [clientCode, count] of Object.entries(r.errors)) {
    if (count !== 0) problems.push(`erro de protocolo ${clientCode}=${count}`);
  }
  if (r.nanFields || r.exceptions.length || r.disconnects.length || r.badTarget) {
    problems.push(`NaN=${r.nanFields}, exceções=${r.exceptions.length}, desconexões=${r.disconnects.length}, bad_target=${r.badTarget}`);
  }
  return problems;
}
