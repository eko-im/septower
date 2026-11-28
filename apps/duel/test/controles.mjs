// Executado no runner com as dependências Playwright do job de telas.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { startServer } from '../src/server.ts';

const pw = await import(process.env.PLAYWRIGHT ?? 'playwright');
const { chromium, devices } = pw.chromium ? pw : pw.default;
const out = process.env.OUT ?? 'screens';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
try {
  const server = await startServer(0, '127.0.0.1');
  try {
    const origin = `http://127.0.0.1:${server.port}`;
    const arena = await browser.newPage();
    await arena.goto(origin);
    await arena.locator('#join-help').waitFor();
    await arena.screenshot({ path: join(out, 'duelo-convite.png') });
    const first = await browser.newPage(devices['Pixel 7']);
    await first.goto(`${origin}/play`);
    await first.getByRole('heading', { name: 'P1 · Turquesa' }).waitFor();
    const rotate = first.getByRole('button', { name: 'Girar a peça' });
    assert.ok(await rotate.isDisabled(), 'o primeiro celular não pode jogar sozinho');
    const second = await browser.newPage(devices['Pixel 7']);
    await second.goto(`${origin}/play`);
    await arena.getByText('Corrida em andamento', { exact: true }).waitFor();
    await rotate.tap(); // Aguarda o controle habilitar sem tocar em «Iniciar».
    for (const button of await first.locator('#pad button').all()) {
      const box = await button.boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44, `alvo pequeno: ${await button.innerText()}`);
    }
    assert.ok(await first.locator('footer').isVisible());
    await first.screenshot({ path: join(out, 'duelo-controle.png'), fullPage: true });
  } finally { await server.close(); }
} finally { await browser.close(); }
