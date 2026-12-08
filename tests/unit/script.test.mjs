import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPiece } from '../../src/pieces/artifacts.mjs';
import { checkHook, readScript, validateClaims } from '../../src/script/claims.mjs';
import { beatsHash, readBeats, writeBeats } from '../../src/script/beats.mjs';
import { checkApproval, writeApproval } from '../../src/script/approval.mjs';
import { importResearch } from '../../src/research/sources.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIX_RESEARCH = join(ROOT, 'tests', 'fixtures', 'research');
const FIX_SCRIPT = join(ROOT, 'tests', 'fixtures', 'script');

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

function tempPiece() {
  const root = mkdtempSync(join(tmpdir(), 'studio-script-'));
  const pieceDir = join(root, '001-prueba-de-calibracion');
  createPiece({ pieceDir, brief });
  return { root, pieceDir };
}

async function seedResearch(pieceDir) {
  await importResearch({ pieceDir, filePath: join(FIX_RESEARCH, 'sources-ok.md') });
}

function seedScript(pieceDir, fixture) {
  writeFileSync(join(pieceDir, 'script.md'), readFileSync(join(FIX_SCRIPT, fixture), 'utf8'));
}

test('readScript: claims del frontmatter y beats del cuerpo en orden', () => {
  const { root, pieceDir } = tempPiece();
  try {
    seedScript(pieceDir, 'script-ok.md');
    const script = readScript(pieceDir);
    assert.equal(script.claims.length, 2);
    assert.deepEqual(script.claims[1].source_ids, ['src-2', 'src-3']);
    assert.equal(script.beats.length, 2);
    assert.equal(script.beats[0].index, 1);
    assert.equal(script.beats[0].duration, 5);
    assert.equal(script.beats[1].duration, 10);
    assert.match(script.beats[1].text, /habito minimo|hábito mínimo/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('validateClaims: acepta claims que referencian fuentes existentes', async () => {
  const { root, pieceDir } = tempPiece();
  try {
    await seedResearch(pieceDir);
    seedScript(pieceDir, 'script-ok.md');
    const { claims } = readScript(pieceDir);
    const ids = new Set(['src-1', 'src-2', 'src-3']);
    assert.deepEqual(validateClaims(claims, ids), { ok: true });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('claim-unreferenced: source_ids inexistente bloquea (RF-31)', () => {
  const { root, pieceDir } = tempPiece();
  try {
    seedScript(pieceDir, 'script-claim-unreferenced.md');
    const { claims } = readScript(pieceDir);
    const result = validateClaims(claims, new Set(['src-1', 'src-2', 'src-3']));
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'claim-unreferenced');
    assert.match(result.message, /src-99/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('claim-unreferenced: entrada sin source_ids también bloquea', () => {
  const result = validateClaims([{ text: 'Afirmación sin fuente', source_ids: [] }], new Set(['src-1']));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'claim-unreferenced');
});

test('hook_provenance: manual habilita y assisted bloquea casilla 2 (RF-26)', () => {
  assert.deepEqual(checkHook('manual'), { ok: true });
  const assisted = checkHook('assisted');
  assert.equal(assisted.ok, false);
  assert.equal(assisted.reason, 'hook-not-manual');
});

test('writeBeats: un beat por encabezado ## Beat n, en orden y con duración', async () => {
  const { root, pieceDir } = tempPiece();
  try {
    await seedResearch(pieceDir);
    seedScript(pieceDir, 'script-ok.md');
    const { beats } = readScript(pieceDir);
    writeBeats(pieceDir, { topic: brief.topic, beats });

    const markdown = readFileSync(join(pieceDir, 'beats.md'), 'utf8');
    assert.match(markdown, /## Beat 1 · 5s/);
    assert.match(markdown, /## Beat 2 · 10s/);

    const parsed = readBeats(pieceDir);
    assert.deepEqual(parsed.map((beat) => beat.index), [1, 2]);
    assert.deepEqual(parsed.map((beat) => beat.duration), [5, 10]);
    assert.equal(beatsHash(parsed), beatsHash(beats));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('approval: hash válido y approval-stale al editar beats (RF-28/RF-29)', async () => {
  const { root, pieceDir } = tempPiece();
  try {
    await seedResearch(pieceDir);
    seedScript(pieceDir, 'script-ok.md');
    writeBeats(pieceDir, { topic: brief.topic, beats: readScript(pieceDir).beats });

    const approval = writeApproval(pieceDir, { by: 'operador', at: '2026-12-07T00:00:00.000Z' });
    assert.match(approval.beats_sha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(checkApproval(pieceDir), { ok: true });

    const stale = `${readFileSync(join(pieceDir, 'beats.md'), 'utf8')}\nCambio posterior a la aprobación.\n`;
    writeFileSync(join(pieceDir, 'beats.md'), stale);
    const result = checkApproval(pieceDir);
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'approval-stale');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
