import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { probeEngine, requireOperational } from '../../src/render/engines.mjs';
import { resolveInputs, selectPieceClipIds } from '../../src/render/inputs.mjs';

function clip(extra = {}) {
  return {
    id: 'motion-ok',
    kind: 'motion',
    license: 'owned',
    provenance: { ai_generated: false, contains_real_person: false },
    duration: 2,
    added_by_piece: '001-prueba-de-calibracion',
    files: ['clips/motion-ok.mp4'],
    ...extra
  };
}

test('clip_id inexistente en los insumos → parada antes de renderizar (RF-57)', () => {
  const index = { version: 1, clips: [clip()] };
  const resolved = resolveInputs({ index, piece: '001-prueba-de-calibracion', clipIds: ['ghost-000'] });
  assert.equal(resolved.ok, false);
  assert.equal(resolved.reason, 'clip-missing');
  assert.equal(resolved.clip_id, 'ghost-000');
  assert.match(resolved.message, /ghost-000/);
});

test('clip bloqueado (licencia fuera del enum) → clip-blocked (RF-57, RF-59)', () => {
  const index = { version: 1, clips: [clip({ id: 'motion-bad', license: 'fair-use' })] };
  const resolved = resolveInputs({ index, piece: '001-prueba-de-calibracion' });
  assert.equal(resolved.ok, false);
  assert.equal(resolved.reason, 'clip-blocked');
  assert.equal(resolved.clip_id, 'motion-bad');
});

test('resolveInputs deriva los clips por added_by_piece y admite ids explícitos', () => {
  const index = {
    version: 1,
    clips: [
      clip(),
      clip({ id: 'motion-otra', added_by_piece: '002-otra' }),
      clip({ id: 'audio-1', kind: 'audio' })
    ]
  };
  assert.deepEqual(selectPieceClipIds(index, '001-prueba-de-calibracion'), ['motion-ok']);
  const derived = resolveInputs({ index, piece: '001-prueba-de-calibracion' });
  assert.equal(derived.ok, true);
  assert.deepEqual(derived.clips.map((entry) => entry.id), ['motion-ok']);

  const explicit = resolveInputs({ index, piece: '001-prueba-de-calibracion', clipIds: ['motion-ok', 'motion-otra'] });
  assert.equal(explicit.ok, true);
  assert.deepEqual(explicit.clips.map((entry) => entry.id), ['motion-ok', 'motion-otra']);
});

test('motor cuyo entrypoint no responde a --version → bloqueo que nombra el motor (RF-52)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-engine-'));
  try {
    const broken = join(dir, 'broken.mjs');
    writeFileSync(broken, 'process.exit(3);\n');
    const config = { ghost: { entry: ['node', broken], version_args: ['--version'] } };

    const probe = probeEngine('ghost', { config });
    assert.equal(probe.ok, false);
    assert.equal(probe.reason, 'engine-not-operational');
    assert.equal(probe.engine, 'ghost');

    assert.throws(
      () => requireOperational('ghost', { config }),
      (error) => error.code === 'engine-not-operational' && /ghost/.test(error.message)
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('motor operativo que responde --version se acepta', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-engine-ok-'));
  try {
    const good = join(dir, 'good.mjs');
    writeFileSync(good, 'console.log("ghost 1.0");\n');
    const config = { ghost: { entry: ['node', good], version_args: ['--version'] } };
    const probe = probeEngine('ghost', { config });
    assert.equal(probe.ok, true);
    assert.match(probe.version, /ghost 1\.0/);
    assert.equal(requireOperational('ghost', { config }).ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
