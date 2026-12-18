import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Phone, redactFarm } from './campo-appium.js';

// Substituir o processo, não a função aws: exercitar também os limites de erro e de JSON da CLI.
const cli = vi.hoisted(() => {
  vi.stubEnv('AWS_PROFILE', 'perfil-de-teste');
  vi.stubEnv('AWS_CLI', '/sem-cli-real/no-campo');
  return vi.fn<(operation: string, args: string[]) => unknown>();
});
vi.mock('node:child_process', () => ({
  execFile(_bin: string, args: string[], _options: unknown, done: (error: unknown, data?: { stdout: string }) => void) {
    try { done(null, { stdout: JSON.stringify(cli(args[1]!, args)) }); }
    catch (e) { done(e); }
  },
}));
vi.mock('node:timers/promises', () => ({
  async setTimeout(ms: number, _value?: unknown, options?: { signal?: AbortSignal }) {
    options?.signal?.throwIfAborted();
    vi.setSystemTime(Date.now() + ms);
  },
}));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('rede proibida no teste')));
});
afterAll(() => vi.unstubAllEnvs());
afterEach(() => { cli.mockReset(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const project = 'arn:aws:devicefarm:us-west-2:000000000000:project:fixture';
function phone() {
  return new Phone('iPhone', 'tavio', { project, devices: [{
    name: 'Apple iPhone 16', os: '18.6.2', arn: 'aparelho', platform: 'IOS', availability: 'AVAILABLE',
    formFactor: 'PHONE', fleetType: 'PUBLIC', remoteAccessEnabled: true,
  }] }, new AbortController().signal);
}

it('não repassa argumentos, conta, ARN, stderr ou cause da CLI', async () => {
  cli.mockImplementation((_operation, args) => {
    throw Object.assign(new Error(`Command failed: ${args.join(' ')}\nsegredo no stderr`), { code: 254, stderr: 'segredo' });
  });
  const error = await phone().connect().catch((e: Error) => e);
  expect(error).toBeInstanceOf(Error);
  expect(error?.message).toBe('AWS create-remote-access-session: 254');
  expect(error?.cause).toBeUndefined();
  expect(String(error?.stack)).not.toMatch(/perfil-de-teste|segredo|arn:aws:|000000000000/);
});

it('recusa códigos de erro arbitrários e oculta identificadores mesmo fora da CLI', async () => {
  cli.mockImplementation(() => { throw Object.assign(new Error(project), { code: project }); });
  await expect(phone().connect()).rejects.toThrow(/^AWS create-remote-access-session: CLI_FAILURE$/);
  expect(redactFarm(`conta=000000000000 recurso=${project} fim`)).toBe('conta=<redacted> recurso=<redacted> fim');
});

it('reconcilia criação sem resposta, ignora outra reserva e repete Stop só enquanto ativa', async () => {
  const p = phone();
  let lists = 0;
  let stops = 0;
  let reads = 0;
  const stopped: string[] = [];
  cli.mockImplementation((operation, args) => {
    switch (operation) {
      case 'create-remote-access-session': throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' });
      case 'list-remote-access-sessions': {
        if (++lists === 1) throw new Error('indisponível');
        const others = [{ name: 'outro', arn: 'não tocar', status: 'RUNNING' }];
        if (lists >= 3) others.push({ name: p.evidence.session, arn: 'minha', status: 'RUNNING' });
        return { remoteAccessSessions: others };
      }
      case 'stop-remote-access-session':
        stopped.push(args[args.indexOf('--arn') + 1]!);
        if (++stops === 1) throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' });
        return {};
      case 'get-remote-access-session':
        return { remoteAccessSession: { status: ['RUNNING', 'STOPPING', 'COMPLETED'][reads++], deviceMinutes: { total: reads === 3 ? 2.7 : 0 } } };
    }
  });
  await expect(p.connect()).rejects.toThrow('ETIMEDOUT');
  await p.stop(new AbortController().signal);
  expect(stopped).toEqual(['minha', 'minha']);
  expect(p.evidence).toMatchObject({ cleanup: 'COMPLETED', deviceMinutes: { total: 2.7 } });
  expect(cli.mock.calls.filter(([op]) => op === 'create-remote-access-session')).toHaveLength(1);
});

it('confirma por ARN conhecido o Stop aceito mesmo quando a CLI dá timeout', async () => {
  const p = phone();
  let active = true;
  cli.mockImplementation((op) => {
    if (op === 'create-remote-access-session') return { remoteAccessSession: { arn: 'minha' } };
    if (op === 'stop-remote-access-session') {
      active = false;
      throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' });
    }
    return { remoteAccessSession: { status: active ? 'RUNNING' : 'COMPLETED', deviceMinutes: { total: 3 } } };
  });
  await expect(p.connect()).rejects.toThrow('remoteDriverEndpoint');
  await p.stop(new AbortController().signal);
  expect(p.evidence.cleanup).toBe('COMPLETED');
  expect(cli.mock.calls.map(([op]) => op)).toEqual([
    'create-remote-access-session', 'get-remote-access-session', 'stop-remote-access-session', 'get-remote-access-session',
  ]);
});

it('não declara encerrada uma sessão ausente após o prazo de reconciliação', async () => {
  const p = phone();
  cli.mockImplementation((op) => {
    if (op === 'create-remote-access-session') throw new Error('sem resposta');
    return { remoteAccessSessions: [] };
  });
  await expect(p.connect()).rejects.toThrow('CLI_FAILURE');
  const started = Date.now();
  await expect(p.stop(new AbortController().signal)).rejects.toThrow(/UNRESOLVED.*sessão não localizada/);
  expect(Date.now() - started).toBeLessThan(180_000);
  expect(p.evidence.cleanup).toBe('UNRESOLVED');
  expect(cli.mock.calls.some(([op]) => op === 'stop-remote-access-session')).toBe(false);
});

function running(endpoint: string) {
  cli.mockImplementation(() => ({
    remoteAccessSession: { arn: 'minha', status: 'RUNNING', endpoints: { remoteDriverEndpoint: endpoint } },
  }));
  return phone();
}

it.each(['operador:privado@', 'somente-usuario@', ':privado@', '@'])('recusa userinfo %s antes do fetch', async (userinfo) => {
  const p = running(`https://${userinfo}exemplo.invalid/remote-endpoint/privado`);
  await expect(p.connect()).rejects.toThrow(/^Appium: endpoint inválido$/);
  expect(fetch).not.toHaveBeenCalled();
});

it('não propaga a URL privada em falhas de transporte ou na resposta de erro do Appium', async () => {
  const endpoint = 'https://exemplo.invalid/remote-endpoint/privado';
  const p = running(endpoint);
  vi.mocked(fetch).mockRejectedValueOnce(new TypeError(`fetch ${endpoint}`));
  await expect(p.connect()).rejects.toThrow(/^Appium POST \/session: falha de transporte$/);
  const q = running(endpoint);
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({
    value: { error: endpoint, message: `net::ERR_NAME_NOT_RESOLVED ${endpoint}` },
  }, { status: 500 }));
  await expect(q.connect()).rejects.toThrow(/^Appium POST \/session: HTTP 500 net::ERR_NAME_NOT_RESOLVED$/);
});

it('toca os três alvos em ordem, com um dedo, somando a barra do Safari uma única vez', async () => {
  const p = running('https://exemplo.invalid/remote-endpoint/privado');
  const send = vi.mocked(fetch);
  for (const value of [
    { sessionId: 'offline', capabilities: {} },
    [{ x: 40, y: 100, width: 390 }, { x: 65, y: 300, width: 390 }, { x: 200, y: 500, width: 390 }],
    { top: 180, width: 1170 }, null,
  ]) send.mockResolvedValueOnce(Response.json({ value }));
  await p.connect();
  await p.tapPad('#left', '#rotate', '#drop');
  const sent = JSON.parse(String(send.mock.calls.at(-1)![1]!.body)).actions;
  expect(sent).toHaveLength(1);
  expect(sent[0].parameters.pointerType).toBe('touch');
  expect(sent[0].actions.filter((a: { type: string }) => a.type !== 'pause')).toMatchObject([
    { type: 'pointerMove', x: 40, y: 160 }, { type: 'pointerDown' }, { type: 'pointerUp' },
    { type: 'pointerMove', x: 65, y: 360 }, { type: 'pointerDown' }, { type: 'pointerUp' },
    { type: 'pointerMove', x: 200, y: 560 }, { type: 'pointerDown' }, { type: 'pointerUp' },
  ]);
});
