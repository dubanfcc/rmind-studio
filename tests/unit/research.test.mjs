import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPiece } from '../../src/pieces/artifacts.mjs';
import {
  MIN_OK_SOURCES,
  evaluateResearchGate,
  importResearch,
  parseSourcesFile,
  readResearch
} from '../../src/research/sources.mjs';
import { checkLink } from '../../src/research/links.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIX = join(ROOT, 'tests', 'fixtures', 'research');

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
  const root = mkdtempSync(join(tmpdir(), 'studio-research-'));
  const pieceDir = join(root, '001-prueba-de-calibracion');
  createPiece({ pieceDir, brief });
  return { root, pieceDir };
}

test('parseSourcesFile: extrae las fuentes con todos sus campos', () => {
  const { sources } = parseSourcesFile(join(FIX, 'sources-ok.md'));
  assert.equal(sources.length, 3);
  assert.deepEqual(Object.keys(sources[0]), [
    'id',
    'url',
    'title',
    'consulted_at',
    'link_status',
    'checked_at'
  ]);
  assert.equal(sources[0].id, 'src-1');
  assert.equal(sources[2].link_status, 'ok');
});

test('offline: marca pendiente y bloquea la investigación (RF-24)', async () => {
  const { root, pieceDir } = tempPiece();
  try {
    const gate = await importResearch({
      pieceDir,
      filePath: join(FIX, 'sources-ok.md'),
      offline: true
    });
    assert.equal(gate.ok, false);
    assert.equal(gate.reason, 'fuentes-insuficientes');
    assert.equal(gate.okCount, 0);
    assert.equal(gate.pending, 3);
    assert.ok(gate.sources.every((source) => source.link_status === 'pendiente'));

    const stored = readResearch(pieceDir);
    assert.ok(stored.sources.every((source) => source.link_status === 'pendiente'));
    assert.match(readFileSync(join(pieceDir, 'research.md'), 'utf8'), /link_status: "pendiente"/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('2 ok + 1 rota: bloqueo con fuentes-insuficientes y conteo (RF-21/RF-23)', async () => {
  const { root, pieceDir } = tempPiece();
  try {
    const gate = await importResearch({
      pieceDir,
      filePath: join(FIX, 'sources-2ok-1rota.md')
    });
    assert.equal(gate.ok, false);
    assert.equal(gate.reason, 'fuentes-insuficientes');
    assert.equal(gate.okCount, 2);
    assert.equal(gate.required, MIN_OK_SOURCES);
    assert.equal(gate.broken, 1);
    assert.equal(gate.sources.filter((source) => source.link_status === 'rota').length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('3 fuentes ok: la investigación queda lista', async () => {
  const { root, pieceDir } = tempPiece();
  try {
    const gate = await importResearch({ pieceDir, filePath: join(FIX, 'sources-ok.md') });
    assert.equal(gate.ok, true);
    assert.equal(gate.reason, null);
    assert.equal(gate.okCount, 3);
    assert.equal(readResearch(pieceDir).sources.length, 3);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('evaluateResearchGate: cuenta solo ok e ignora rotas/pendientes', () => {
  const gate = evaluateResearchGate([
    { id: 'a', link_status: 'ok' },
    { id: 'b', link_status: 'rota' },
    { id: 'c', link_status: 'pendiente' },
    { id: 'd', link_status: 'inalcanzable' }
  ]);
  assert.equal(gate.okCount, 1);
  assert.equal(gate.broken, 1);
  assert.equal(gate.unreachable, 1);
  assert.equal(gate.pending, 1);
  assert.equal(gate.ok, false);
  assert.equal(gate.reason, 'fuentes-insuficientes');
});

test('checkLink: ok, rota e inalcanzable con fetch inyectable (RF-22)', async () => {
  assert.equal(await checkLink('https://x', async () => ({ ok: true, status: 200 })), 'ok');
  assert.equal(await checkLink('https://x', async () => ({ ok: false, status: 404 })), 'rota');
  assert.equal(
    await checkLink('https://x', async () => {
      throw new Error('sin red');
    }),
    'inalcanzable'
  );
});

test('importResearch reutiliza research.md existente y fusiona por id', async () => {
  const { root, pieceDir } = tempPiece();
  try {
    writeFileSync(
      join(pieceDir, 'research.md'),
      '---\nsources:\n  - id: src-1\n    url: https://example.org/meditacion\n    title: "Previa"\n    consulted_at: 2026-11-01\n    link_status: pendiente\n---\n\n# Investigación\n'
    );
    const gate = await importResearch({ pieceDir, filePath: join(FIX, 'sources-ok.md') });
    assert.equal(gate.sources.length, 3);
    assert.equal(gate.ok, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
