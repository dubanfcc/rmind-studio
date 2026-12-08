import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPiece } from '../../src/pieces/artifacts.mjs';
import { evaluateStages } from '../../src/pieces/lifecycle.mjs';
import { importResearch } from '../../src/research/sources.mjs';
import { readScript } from '../../src/script/claims.mjs';
import { writeBeats } from '../../src/script/beats.mjs';
import { writeApproval } from '../../src/script/approval.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIX_RESEARCH = join(ROOT, 'tests', 'fixtures', 'research');
const FIX_SCRIPT = join(ROOT, 'tests', 'fixtures', 'script');

const VALID_STATES = new Set(['ready', 'missing', 'blocked', 'failed']);

const brief = {
  topic: 'Prueba de calibración',
  engine: 'board',
  engine_reason: 'prueba técnica',
  engine_decision_by: 'operador',
  engine_decision_at: '2026-12-07T00:00:00.000Z',
  variation_note: '',
  hook_provenance: 'manual',
  target_duration: 30,
  voice_mode: 'test'
};

function byName(stages) {
  return Object.fromEntries(stages.map((stage) => [stage.name, stage]));
}

async function seedApproved(pieceDir) {
  await importResearch({ pieceDir, filePath: join(FIX_RESEARCH, 'sources-ok.md') });
  writeFileSync(join(pieceDir, 'script.md'), readFileSync(join(FIX_SCRIPT, 'script-ok.md'), 'utf8'));
  writeBeats(pieceDir, { topic: brief.topic, beats: readScript(pieceDir).beats });
  writeApproval(pieceDir, { by: 'operador', at: '2026-12-07T00:00:00.000Z' });
}

test('pieza inexistente: todas las etapas missing y exit de consulta posible', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-life-'));
  try {
    const stages = evaluateStages(join(dir, '404-no-existe'));
    assert.equal(stages.length, 10);
    for (const stage of stages) {
      assert.equal(stage.state, 'missing');
      assert.ok(typeof stage.reason === 'string' && stage.reason.length > 0);
      assert.ok(typeof stage.artifact === 'string' && stage.artifact.length > 0);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pieza recién creada: research bloqueada por fuentes y el resto hereda el bloqueo', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-life-'));
  try {
    const pieceDir = join(dir, '001-prueba-de-calibracion');
    const artifacts = createPiece({ pieceDir, brief });
    assert.equal(artifacts.length, 10);

    const attestation = JSON.parse(readFileSync(join(pieceDir, 'attestation.json'), 'utf8'));
    assert.equal(Object.keys(attestation.cells).length, 9);
    assert.ok(Object.values(attestation.cells).every((value) => value === null));

    const stages = evaluateStages(pieceDir);
    const named = byName(stages);

    assert.equal(named.brief.state, 'ready');
    assert.equal(named.research.state, 'blocked');
    assert.equal(named.research.reason, 'fuentes-insuficientes');
    for (const name of ['script', 'beats', 'approve', 'voice', 'timings', 'render', 'gate', 'publish']) {
      assert.equal(named[name].state, 'blocked', `${name} debería heredar el bloqueo`);
      assert.equal(named[name].reason, 'fuentes-insuficientes');
    }

    for (const stage of stages) {
      assert.ok(VALID_STATES.has(stage.state), `estado inválido: ${stage.state}`);
      assert.ok('reason' in stage);
      assert.ok('artifact' in stage);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pieza aprobada: research/script/beats/approve ready y editar beats da approval-stale (RF-29/RF-30)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-life-'));
  try {
    const pieceDir = join(dir, '001-prueba-de-calibracion');
    createPiece({ pieceDir, brief });
    await seedApproved(pieceDir);

    const ready = byName(evaluateStages(pieceDir));
    assert.equal(ready.brief.state, 'ready');
    assert.equal(ready.research.state, 'ready');
    assert.equal(ready.script.state, 'ready');
    assert.equal(ready.beats.state, 'ready');
    assert.equal(ready.approve.state, 'ready');
    assert.equal(ready.voice.state, 'missing');

    const beatsFile = join(pieceDir, 'beats.md');
    writeFileSync(beatsFile, `${readFileSync(beatsFile, 'utf8')}\nAjuste posterior a la aprobación.\n`);

    const stale = byName(evaluateStages(pieceDir));
    assert.equal(stale.approve.state, 'blocked');
    assert.equal(stale.approve.reason, 'approval-stale');
    for (const name of ['voice', 'timings', 'render', 'gate', 'publish']) {
      assert.equal(stale[name].state, 'blocked');
      assert.equal(stale[name].reason, 'approval-stale');
    }

    writeBeats(pieceDir, { topic: brief.topic, beats: readScript(pieceDir).beats });
    writeApproval(pieceDir, { by: 'operador', at: '2026-12-07T01:00:00.000Z' });

    const restored = byName(evaluateStages(pieceDir));
    assert.equal(restored.approve.state, 'ready');
    assert.equal(restored.voice.state, 'missing');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
