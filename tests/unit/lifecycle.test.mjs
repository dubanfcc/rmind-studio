import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPiece } from '../../src/pieces/artifacts.mjs';
import { evaluateStages } from '../../src/pieces/lifecycle.mjs';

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

test('pieza recién creada: brief ready y approve bloqueada por falta de hash', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-life-'));
  try {
    const pieceDir = join(dir, '001-prueba-de-calibracion');
    const artifacts = createPiece({ pieceDir, brief });
    assert.equal(artifacts.length, 10);

    const stages = evaluateStages(pieceDir);
    const byName = Object.fromEntries(stages.map((stage) => [stage.name, stage]));

    assert.equal(byName.brief.state, 'ready');
    assert.equal(byName.research.state, 'ready');
    assert.equal(byName.approve.state, 'blocked');
    assert.equal(byName.approve.reason, 'approval-pending');
    assert.equal(byName.voice.state, 'missing');
    assert.equal(byName.publish.state, 'missing');

    for (const stage of stages) {
      assert.ok(VALID_STATES.has(stage.state), `estado inválido: ${stage.state}`);
      assert.ok('reason' in stage);
      assert.ok('artifact' in stage);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
