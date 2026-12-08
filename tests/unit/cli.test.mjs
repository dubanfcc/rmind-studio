import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI = join(ROOT, 'src', 'cli.mjs');

function runCli(args) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true
  });
}

test('subcomando desconocido: exit != 0 y uso correcto', () => {
  const result = runCli(['volar']);
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}${result.stderr}`, /Uso: studio/);
  assert.match(`${result.stdout}${result.stderr}`, /Subcomando desconocido: volar/);
});

test('status de pieza inexistente: exit 0 y etapas missing', () => {
  const result = runCli(['status', '--piece', '999-no-existe', '--json']);
  assert.equal(result.status, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.piece, '999-no-existe');
  assert.equal(payload.stages.length, 10);
  assert.ok(payload.stages.every((stage) => stage.state === 'missing'));
  assert.ok(payload.stages.every((stage) => 'reason' in stage && 'artifact' in stage));
  assert.deepEqual(payload.cost, { piece_usd: 0, month_usd: 0 });
});
