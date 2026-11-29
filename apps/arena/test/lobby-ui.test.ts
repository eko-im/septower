// Lobby da arena, rodada 6 (#33, #68): Iniciar com sala vazia, acentos dos textos e favicon.
// O layout do celular (N5) e medido no navegador em shots.mjs (lobby 390x844); aqui, a regra e a fonte.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ROOM_CONFIG, type RoomState, type SeatInfo } from '@septower/shared/net';
import { canStart } from '../src/ui.js';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const seat = (bot: boolean): SeatInfo => ({ index: 0, name: 'Ana', character: null, ready: false, connected: true, bot, matchIndex: null });
const room = (seats: SeatInfo[], bots = 0): RoomState => ({ code: 'ABCD', phase: 'lobby', config: { ...DEFAULT_ROOM_CONFIG, bots }, joinUrl: 'http://x/play/', seats });

describe('lobby da arena (r6)', () => {
  it('Iniciar desligado com sala vazia e 0 bots; ligado com 1 jogador ou com bots pedidos', () => {
    expect(canStart(room([]))).toBe(false);
    expect(canStart(room([seat(false)]))).toBe(true);
    expect(canStart(room([], 2))).toBe(true);
  });

  it('o lobby liga o disabled do botao Iniciar a canStart', () => {
    expect(read('../src/ui.ts')).toMatch(/this\.startBtn\.disabled = !canStart\(room\);/);
  });

  it('textos da arena com acento (Ninguém, Episódio, Regressão, lançadas, Gestão, revisão, Prévia)', () => {
    const src = read('../src/ui.ts') + read('../src/look.ts') + read('../index.html');
    for (const bad of ['Ninguem', "'Episodio'", 'Regressao:', ' lancadas', 'Gestao de', 'em revisao', 'Previa falsa']) expect(src, bad).not.toContain(bad);
    for (const good of ['Ninguém entrou ainda', "'Episódio'", 'Regressão: +', ' lançadas', 'Gestão de Crise', 'ADR em revisão', 'Prévia falsa']) expect(src, good).toContain(good);
  });

  it('favicon: link no index.html e o arquivo em public/ (sem isto o navegador pede /favicon.ico e leva 404)', () => {
    expect(read('../index.html')).toMatch(/<link rel="icon" type="image\/svg\+xml" href="\/favicon\.svg" \/>/);
    expect(existsSync(new URL('../public/favicon.svg', import.meta.url))).toBe(true);
    expect(read('../public/favicon.svg')).toMatch(/^<svg /);
  });

  it('shots.mjs mede o celular 390x844: Iniciar inteiro sem rolar, sem rolagem lateral, e o favicon responde 200', () => {
    const shots = read('../scripts/shots.mjs');
    expect(shots).toMatch(/setViewportSize\(\{ width: 390, height: 844 \}\)/);
    expect(shots).toMatch(/!phone\.start\?\.inView/);
    expect(shots).toMatch(/phone\.scrollW > phone\.w/);
    expect(shots).toMatch(/report\.favicon !== 200/);
  });
});
