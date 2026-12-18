import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const fakeAws = `#!/bin/sh
set -eu
case "$2" in
  list-projects) echo '{"projects":[{"name":"septower-campo","arn":"campo"}]}' ;;
  list-remote-access-sessions) echo '{"remoteAccessSessions":[]}' ;;
  list-devices) echo '{"devices":[
    {"arn":"apple","name":"Apple iPhone 16","os":"18.6.2","platform":"IOS","formFactor":"PHONE","fleetType":"PUBLIC","availability":"AVAILABLE","remoteAccessEnabled":true},
    {"arn":"pixel","name":"Google Pixel 9","os":"16","platform":"ANDROID","formFactor":"PHONE","fleetType":"PUBLIC","availability":"AVAILABLE","remoteAccessEnabled":true}]}' ;;
  create-remote-access-session)
    while [ "$1" != --device-arn ]; do shift; done
    printf '{"remoteAccessSession":{"arn":"%s"}}' "$2" ;;
  stop-remote-access-session)
    while [ "$1" != --arn ]; do shift; done
    echo "$2" >> "$HOME/stops"; : > "$HOME/stopped-$2"; echo '{}' ;;
  get-remote-access-session)
    while [ "$1" != --arn ]; do shift; done
    if [ -e "$HOME/stopped-$2" ]; then
      echo '{"remoteAccessSession":{"status":"COMPLETED","deviceMinutes":{"total":1}}}'
    else
      echo '{"remoteAccessSession":{"status":"RUNNING","endpoints":{"remoteDriverEndpoint":"https://appium.invalid/remote-endpoint/fixture"}}}'
    fi ;;
  *) exit 2 ;;
esac
`;

it.skipIf(process.platform === 'win32')('Ctrl+C no grupo do npm aguarda Stop de ambos, mesmo com o processo ocupado', async () => {
  const home = mkdtempSync(join(tmpdir(), 'campo-sigint-'));
  try {
    const key = join(home, 'chave');
    writeFileSync(key, 'chave-ficticia', { mode: 0o600 });
    writeFileSync(join(home, 'aws'), fakeAws, { mode: 0o700 });
    writeFileSync(join(home, 'dig'), '#!/bin/sh\necho 127.0.0.1\n', { mode: 0o700 });
    writeFileSync(join(home, 'curl'), '#!/bin/sh\necho ok; echo 200\n', { mode: 0o700 });
    // --ignore-scripts omite o prebuild (sem alterar dist); o npm executa o próprio campo:devicefarm.
    const child = spawn('npm', ['--offline', '--ignore-scripts', 'run', 'campo:devicefarm'], {
      cwd: fileURLToPath(new URL('../../', import.meta.url)), detached: true,
      env: {
        HOME: home, PATH: [home, dirname(process.execPath), process.env.PATH].join(delimiter),
        AWS_PROFILE: 'sem-rede', AWS_CLI: 'aws', AWS_EC2_METADATA_DISABLED: 'true',
        CAMPO_ACCESS_KEY_FILE: key, CAMPO_BASE: 'https://septower-campo.fly.dev',
        PLAYWRIGHT: fileURLToPath(new URL('./campo-process-fixture.ts', import.meta.url)),
      },
    });
    let output = '';
    let interrupted = false;
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.stdout.on('data', (chunk) => {
      output += chunk;
      if (!interrupted && output.includes('duas-reservas-ativas')) {
        interrupted = true;
        process.kill(-child.pid!, 'SIGINT');
      }
    });
    try {
      await once(child, 'close', { signal: AbortSignal.timeout(15_000) });
    } catch (e) {
      if (child.pid) process.kill(-child.pid, 'SIGKILL');
      throw e;
    }
    expect(interrupted, output).toBe(true);
    expect(readFileSync(join(home, 'stops'), 'utf8').trim().split('\n').sort()).toEqual(['apple', 'pixel']);
    expect(output).toContain('REPROVADO:');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}, 20_000);
