// Uma única reserva por plataforma. A CLI resolve as credenciais; o endpoint privado nunca sai deste módulo.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

export const APPIUM_DOC = 'https://docs.aws.amazon.com/devicefarm/latest/developerguide/appium-endpoint-interaction.html';
const PROJECT = 'septower-campo';
const run = promisify(execFile);
const profile = process.env.AWS_PROFILE;

export function redactFarm(text: string) {
  return text.replace(/arn:aws:[^\s"'<>]+/gi, '<redacted>')
    .replace(/(?<!\d)\d{12}(?!\d)/g, '<redacted>')
    .replace(/\/remote-endpoint\/[^\s"'<>]+/g, '/remote-endpoint/<redacted>');
}

async function aws<T>(operation: string, ...args: string[]): Promise<T> {
  if (!profile) throw new Error('Defina AWS_PROFILE explicitamente para o ensaio pago');
  const { stdout } = await run(process.env.AWS_CLI ?? 'aws', [
    'devicefarm', operation, '--profile', profile, '--region', 'us-west-2', '--no-cli-pager', '--output', 'json', ...args,
  ], {
    timeout: 25_000, maxBuffer: 8 * 1024 * 1024,
    // Não repetir CreateRemoteAccessSession se a resposta se perder: a API não aceita token de idempotência.
    env: operation.startsWith('create-') ? { ...process.env, AWS_MAX_ATTEMPTS: '1' } : process.env,
  }).catch((error: unknown) => {
    // O erro original de execFile contém argv e stderr, inclusive ARNs. Não o encaminhar nem como cause.
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    const safe = typeof code === 'number' && Number.isInteger(code) && code > 0 && code <= 255
      ? code : typeof code === 'string' && ['ENOENT', 'EACCES', 'ETIMEDOUT', 'EPIPE'].includes(code) ? code : 'CLI_FAILURE';
    throw new Error(`AWS ${operation}: ${safe}`);
  });
  try { return JSON.parse(stdout); }
  catch { throw new Error(`AWS ${operation}: INVALID_JSON`); }
}

interface Device {
  arn: string; name: string; os: string; platform: 'IOS' | 'ANDROID'; availability: string;
  formFactor: string; fleetType: string; remoteAccessEnabled: boolean;
}
interface Session {
  arn: string; name: string; status: string; result: string; device?: Device;
  started?: string; stopped?: string; deviceMinutes?: { total: number; metered: number; unmetered: number };
  endpoints?: { remoteDriverEndpoint?: string };
}
interface ResponseSession { remoteAccessSession: Session }
interface Project { arn: string; name: string }
interface Farm { project: string; devices: Device[] }
const sessions = async (project: string) => (await aws<{ remoteAccessSessions: Session[] }>(
  'list-remote-access-sessions', '--arn', project,
)).remoteAccessSessions;

export async function prepareFarm(): Promise<Farm> {
  const { projects } = await aws<{ projects: Project[] }>('list-projects');
  const project = projects.find((p) => p.name === PROJECT) ?? (await aws<{ project: Project }>('create-project', '--name', PROJECT)).project;
  if ((await sessions(project.arn)).some((s) => s.status !== 'COMPLETED')) throw new Error('O projeto já tem sessão ativa');
  const { devices } = await aws<{ devices: Device[] }>('list-devices');
  return {
    project: project.arn,
    devices: devices.filter((d) => d.formFactor === 'PHONE' && d.fleetType === 'PUBLIC' && d.remoteAccessEnabled &&
      ['HIGHLY_AVAILABLE', 'AVAILABLE'].includes(d.availability)),
  };
}

interface Evidence {
  session: string; model?: string; os?: string; browser: string; browserVersion?: string; userAgent?: string;
  status?: string; result?: string; started?: string; stopped?: string; deviceMinutes?: Session['deviceMinutes'];
  cleanup?: 'COMPLETED' | 'UNRESOLVED';
}

/** A sessão WebDriver usa somente o endpoint gerenciado em GetRemoteAccessSession, sem Appium ou SDK local. */
export class Phone {
  readonly evidence: Evidence;
  private arn?: string;
  private endpoint?: string;
  private driver?: string;
  private requested = false;
  private readonly ios: boolean;
  private viewport?: { top: number; width: number };

  constructor(readonly label: 'iPhone' | 'Android', readonly character: 'tavio' | 'hugo',
    private readonly farm: Farm, private readonly signal: AbortSignal) {
    this.ios = label === 'iPhone';
    this.evidence = { session: `campo-${label}-${randomUUID()}`, browser: this.ios ? 'Safari' : 'Chrome' };
  }

  private async get() {
    const { remoteAccessSession: s } = await aws<ResponseSession>('get-remote-access-session', '--arn', this.arn!);
    const { status, result, started, stopped, deviceMinutes } = s;
    Object.assign(this.evidence, { status, result, started, stopped, deviceMinutes });
    if (s.device) Object.assign(this.evidence, { model: s.device.name, os: s.device.os });
    return s;
  }

  async connect() {
    const model = this.ios ? 'Apple iPhone 16' : 'Google Pixel 9';
    const devices = this.farm.devices.filter((d) => d.name === model && d.platform === (this.ios ? 'IOS' : 'ANDROID'));
    const device = devices.find((d) => d.os === (this.ios ? '18.6.2' : '16')) ?? devices[0];
    if (!device) throw new Error(`${model} indisponível para acesso remoto`);
    this.signal.throwIfAborted();
    this.requested = true;
    const { remoteAccessSession } = await aws<ResponseSession>('create-remote-access-session',
      '--project-arn', this.farm.project, '--device-arn', device.arn, '--name', this.evidence.session,
      '--configuration', 'billingMethod=METERED');
    this.arn = remoteAccessSession.arn;
    const deadline = Date.now() + 180_000;
    while (true) {
      this.signal.throwIfAborted();
      const s = await this.get();
      if (s.status === 'RUNNING') {
        const raw = s.endpoints?.remoteDriverEndpoint;
        if (!raw) throw new Error('GetRemoteAccessSession sem endpoints.remoteDriverEndpoint; confira a versão da AWS CLI');
        const url = URL.parse(raw);
        if (!url || url.protocol !== 'https:' || url.username || url.password || /^https:\/\/[^/?#]*@/i.test(raw)) {
          throw new Error('Appium: endpoint inválido');
        }
        this.endpoint = url.href.replace(/\/+$/, '');
        break;
      }
      if (s.status === 'COMPLETED' || s.status === 'STOPPING' || Date.now() >= deadline) {
        throw new Error(`Device Farm: ${s.status} ${s.result}: sessão não iniciou`);
      }
      await sleep(3000, undefined, { signal: this.signal });
    }
    const capabilities = {
      browserName: this.evidence.browser, platformName: this.ios ? 'iOS' : 'Android',
      'appium:automationName': this.ios ? 'XCUITest' : 'UiAutomator2', 'appium:newCommandTimeout': 240,
      ...(this.ios ? { 'appium:nativeWebTap': true, 'appium:screenshotQuality': 0 } : {}),
    };
    const driver = await this.command<{ sessionId: string; capabilities: { browserVersion?: string } }>(
      'POST', '', { capabilities: { alwaysMatch: capabilities, firstMatch: [{}] } }, 120_000);
    if (!driver.sessionId) throw new Error('Appium não forneceu sessionId');
    this.driver = driver.sessionId;
    this.evidence.browserVersion = driver.capabilities.browserVersion;
  }

  private async command<T>(method: string, path: string, body?: object, timeout = 30_000): Promise<T> {
    const base = `${this.endpoint}/session${this.driver ? `/${this.driver}` : ''}`;
    const operation = `Appium ${method} ${path.startsWith('/element/') ? '/element' : path || '/session'}`;
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        method, redirect: 'error',
        ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
        signal: AbortSignal.any([this.signal, AbortSignal.timeout(timeout)]),
      });
    } catch {
      throw new Error(`${operation}: falha de transporte`);
    }
    const data = await res.json().catch(() => { throw new Error(`${operation}: HTTP ${res.status} sem JSON`); });
    if (!res.ok || data.value?.error) {
      // Nem o erro do fetch nem a mensagem livre do Appium são seguros para o relatório.
      const message = data.value?.message ?? data.message;
      const code = typeof message === 'string' && message.match(/\bnet::ERR_[A-Z_]+\b/)?.[0];
      throw new Error(`${operation}: HTTP ${res.status}${code ? ` ${code}` : ''}`);
    }
    return data.value;
  }

  read<T>(script: string, ...args: string[]) {
    return this.command<T>('POST', '/execute/sync', { script, args });
  }

  async open(url: string) {
    const ua = await this.read<string>('return navigator.userAgent');
    this.evidence.userAgent = ua;
    const version = this.ios ? /Version\/([\d.]+).*Safari\//.exec(ua) : /Chrome\/([\d.]+)/.exec(ua);
    if (!version || (this.ios && !ua.includes('iPhone')) || (!this.ios && !ua.includes('Android'))) {
      throw new Error(`Navegador não confirmado: ${ua}`);
    }
    this.evidence.browserVersion ||= version[1];
    await this.command('POST', '/url', { url });
  }

  async element(selector: string, prefix = '') {
    const deadline = Date.now() + 30_000;
    do {
      const element = await this.read<Record<string, string> | null>(`
        const found = Array.from(document.querySelectorAll(arguments[0])).find(el =>
          el.getClientRects().length && !el.disabled && el.textContent.trim().toLowerCase().startsWith(arguments[1]));
        if (!found) return null;
        const rect = found.getBoundingClientRect();
        if (rect.top < 0 || rect.bottom > innerHeight) found.scrollIntoView({ block: 'center', behavior: 'instant' });
        return found`, selector, prefix);
      const id = element?.['element-6066-11e4-a52e-4f735466cecf'] ?? element?.ELEMENT;
      if (id) return id;
      await sleep(350, undefined, { signal: this.signal });
    } while (Date.now() < deadline);
    throw new Error(`Controle não apareceu: ${selector} ${prefix}`);
  }

  async enterName() {
    const id = await this.element('#name');
    await this.command('POST', `/element/${id}/value`, { text: this.label, value: [...this.label] });
  }

  async tap(selector: string, prefix = '') {
    if (!selector.startsWith('#pad-')) {
      const id = await this.element(selector, prefix);
      return this.command('POST', `/element/${id}/click`, {});
    }
    await this.tapPad(selector);
  }

  /** Medir os alvos juntos e enviar toques reais em sequência, sem uma ida e volta por botão. */
  async tapPad(first: string, ...rest: string[]) {
    const points = await this.read<{ x: number; y: number; width: number }[] | null>(`
      const points = [];
      for (const selector of arguments) {
        const b = document.querySelector(selector);
        if (!b || b.disabled || !b.getClientRects().length) return null;
        const r = b.getBoundingClientRect();
        const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2);
        if (document.elementFromPoint(x, y) !== b) return null;
        points.push({x, y, width: screen.width});
      }
      return points`, first, ...rest);
    if (!points || points.length !== rest.length + 1) throw new Error(`Botão fora da tela: ${[first, ...rest].join(', ')}`);
    let top = 0;
    if (this.ios) {
      // Safari em retrato com a barra embaixo: viewportRect em pixels, gestos do XCUITest em pontos.
      this.viewport ??= await this.command<{ top: number; width: number }>('POST', '/execute/sync', { script: 'mobile: viewportRect', args: [] });
      top = Math.round(this.viewport.top * points[0]!.width / this.viewport.width);
    }
    // Intervalo entre toques maior que a recarga de 8 ticks a 120 Hz, sem segurar uma direção para repetir.
    const actions = points.flatMap(({ x, y }) => [
      { type: 'pointerMove', duration: 0, origin: 'viewport', x, y: y + top },
      { type: 'pointerDown', button: 0 }, { type: 'pause', duration: 45 }, { type: 'pointerUp', button: 0 },
      { type: 'pause', duration: 140 },
    ]);
    await this.command('POST', '/actions', { actions: [{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions }] });
  }

  async screenshot() {
    if (!this.driver) throw new Error('sem sessão Appium');
    const png = Buffer.from(await this.command<string>('GET', '/screenshot'), 'base64');
    if (png.length < 24 || png.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw new Error('Appium não devolveu PNG');
    return png;
  }

  async stop(receiptSignal: AbortSignal) {
    if (!this.requested) return;
    try {
      if (this.driver && !this.signal.aborted) await this.command('DELETE', '', undefined, 5000);
    } finally {
      await this.reconcile(receiptSignal);
    }
  }

  private async reconcile(receiptSignal: AbortSignal) {
    const started = Date.now();
    const settling = () => this.evidence.status === 'STOPPING' || this.evidence.status === 'COMPLETED';
    this.evidence.cleanup = 'UNRESOLVED';
    let lastError = '';
    const record = (error: Error) => { lastError = error.message; };
    do {
      // Uma resposta perdida não autoriza outra criação nem o encerramento de uma sessão alheia.
      if (!this.arn) {
        const list = await sessions(this.farm.project).catch(record);
        const matches = list?.filter((s) => s.name === this.evidence.session);
        if (matches?.length === 1) {
          this.arn = matches[0]!.arn;
          this.evidence.status = matches[0]!.status;
        }
      }
      if (this.arn) {
        // Mesmo após timeout de Stop, consultar o estado: a AWS pode ter aceitado a operação.
        if (!settling()) await aws('stop-remote-access-session', '--arn', this.arn).catch(record);
        const s = await this.get().catch(record);
        if (s?.status === 'COMPLETED' && typeof s.deviceMinutes?.total === 'number') {
          this.evidence.cleanup = 'COMPLETED';
          return;
        }
      }
      if (settling()) {
        // A AWS pode levar vários minutos para publicar o total. Só esta espera é cancelável.
        if (receiptSignal.aborted) break;
        await sleep(10_000, undefined, { signal: receiptSignal }).catch((e) => { if (!receiptSignal.aborted) throw e; });
        if (receiptSignal.aborted) break;
      } else {
        // Reservar margem para as chamadas à CLI antes do teto de 15 min de uso.
        await sleep(3000);
      }
    } while (Date.now() - started < (settling() ? 15 * 60_000 : 90_000));
    const status = this.evidence.status ?? (this.arn ? 'estado desconhecido' : 'sessão não localizada');
    throw new Error(`Device Farm: encerramento UNRESOLVED (${status})${lastError ? `; ${lastError}` : ''}`);
  }
}
