// Matriz de partidas do playtest simulado (run.ts) e a seed de cada uma.
// #100: a seed de cada partida sai de um hash estavel de (modo, dificuldade, episodio, vagas, s, seed base). Antes era
// `1000 * s + contador`, com o contador correndo pela matriz inteira: uma varredura parcial (so RACE/INTERN) pegava
// seeds diferentes da mesma celula dentro da matriz completa, e duas rodadas de formato diferente nao comparavam.
// Agora a mesma celula tem a mesma seed em qualquer recorte e em qualquer ordem da matriz.
import type { DifficultyId, EpisodeId, ModeId } from '@septower/shared';
import type { SimOptions } from './sim.js';

export interface SeedKey {
  mode: ModeId;
  difficulty: DifficultyId;
  episode: EpisodeId;
  seats: 3 | 5 | 7;
  /** Indice da seed pedido em --seeds (1, 2, ...). */
  s: number;
  /** --seed-base: troca o conjunto inteiro de seeds sem mudar a matriz. Padrao 0. */
  base?: number;
}

/** fmix32 do MurmurHash3: bijetiva em uint32 e fmix32(0) = 0. */
function fmix32(x: number): number {
  x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** --seed-base valido: inteiro sem sinal de 32 bits. */
export function parseSeedBase(v: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) throw new Error(`--seed-base precisa ser inteiro 0..4294967295, veio ${v}`);
  return n;
}

/**
 * FNV-1a 32 bits da chave textual da celula, XOR fmix32(base), sem sinal (Rng do jogo usa `seed >>> 0`).
 * A base entra depois do hash da celula por operacao bijetiva: numa celula fixa, bases distintas dao seeds
 * distintas (FNV-1a com a base no prefixo deixava duas bases repetirem a matriz inteira). Base 0 = hash da celula.
 */
export function matchSeed(k: SeedKey): number {
  const key = `${k.mode}|${k.difficulty}|ep${k.episode}|${k.seats}p|s${k.s}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return ((h >>> 0) ^ fmix32((k.base ?? 0) >>> 0)) >>> 0;
}

export interface MatrixOptions {
  seeds: number[];
  modes: ModeId[];
  difficulties: DifficultyId[];
  episodes: EpisodeId[];
  seats: (3 | 5 | 7)[];
  maxSeconds: number;
  seedBase?: number;
  noCast?: boolean;
  /** R10: 1 run por sessao, a serie do lobby (ep. 1..4 + intervalos); teto = 4 partidas + intervalos. */
  series?: { breakSeconds: number };
}

/** Lista de partidas na ordem de execucao (s, modo, dificuldade, episodio, vagas). A ordem nao muda seed nenhuma. */
export function planRuns(m: MatrixOptions): SimOptions[] {
  const runs: SimOptions[] = [];
  for (const s of m.seeds) {
    for (const mode of m.modes) {
      for (const difficulty of m.difficulties) {
        for (const episode of m.series ? [1 as EpisodeId] : m.episodes) {
          for (const seats of m.seats) {
            // Sessao = todos os episodios em serie com o mesmo modo, dificuldade e vagas (duracao: kpi.ts SESSION_DURATION).
            const session = `${mode}/${difficulty}/${seats}p/s${s}${m.noCast ? '/nocast' : ''}`;
            const seed = matchSeed({ mode, difficulty, episode, seats, s, base: m.seedBase ?? 0 });
            const maxSeconds = m.series ? 4 * m.maxSeconds + 3 * m.series.breakSeconds : m.maxSeconds;
            runs.push({ mode, difficulty, episode, seats, seed, session, maxSeconds, ...(m.noCast ? { noCast: true } : {}), ...(m.series ? { series: true } : {}) });
          }
        }
      }
    }
  }
  return runs;
}
