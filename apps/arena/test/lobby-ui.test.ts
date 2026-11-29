// Lobby da arena, rodada 6 (#33, #68): Iniciar com sala vazia, acentos dos textos e favicon.
// O layout do celular (N5) e medido no navegador em shots.mjs (lobby 390x844); aqui, a regra e a fonte.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ROOM_CONFIG, type RoomState, type SeatInfo } from '@septower/shared/net';
import { canStart, tagline } from '../src/ui.js';
import { matchRules } from '../src/shared.js';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const seat = (bot: boolean, ready = true, name = 'Ana', connected = true): SeatInfo => ({ index: 0, name, character: ready ? 'samuel' : null, ready, connected, bot, matchIndex: null });
const room = (seats: SeatInfo[], bots = 0): RoomState => ({ code: 'ABCD', phase: 'lobby', config: { ...DEFAULT_ROOM_CONFIG, bots }, joinUrl: 'http://x/play/', seats });

describe('lobby da arena (r6)', () => {
  it('Iniciar desligado com sala vazia e 0 bots; ligado com 1 jogador ou com bots pedidos', () => {
    expect(canStart(room([]))).toBe(false);
    expect(canStart(room([seat(false)]))).toBe(true);
    expect(canStart(room([], 2))).toBe(true);
  });

  it('auditoria 2 Q2: Iniciar desligado enquanto alguem conectado ainda escolhe (o servidor daria not_ready)', () => {
    expect(canStart(room([seat(false, true), seat(false, false, 'Bruno')]))).toBe(false);
    expect(canStart(room([seat(false, false, 'Bruno')], 3))).toBe(false);
    expect(canStart(room([seat(false, true), seat(false, false, 'Caiu', false)]))).toBe(true); // caiu: o servidor nao espera
    expect(canStart(room([seat(false, true), seat(false, true, 'Bruno')]))).toBe(true);
  });

  it('auditoria 2 U1: a capa diz a regra do modo (meta + 3 s na RACE; vidas nos outros), nunca "mais alto vence"', () => {
    const race = matchRules('RACE', 'STAFF');
    const t = tagline('RACE', 'STAFF');
    expect(t).toContain(`META (${race.goalHeight} m)`);
    expect(t).toContain(`segure ${race.finishHoldSeconds} s`);
    expect(t).toContain(`Em ${race.timeLimitSeconds / 60} min`);
    for (const m of ['SURVIVAL', 'PUZZLE'] as const) expect(tagline(m, 'INTERN')).toMatch(/vence quem ficar com vida/);
    const src = read('../src/ui.ts');
    expect(src).not.toMatch(/mais alto vence/);
    expect(src).toMatch(/this\.tagline\.textContent = tagline\(c\.mode, c\.difficulty\);/);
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
