import { afterAll, afterEach, expect, it, vi } from 'vitest';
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
afterAll(() => vi.unstubAllEnvs());
afterEach(() => { cli.mockReset(); });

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
