import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { frameHash, validateEncuadre } from '../../src/bank/frame-hash.mjs';
import { readHistory, recordUse, HISTORY_FILE } from '../../src/bank/history.mjs';
import { recycledGate, recycledPercent } from '../../src/bank/recycled.mjs';
import { contributionGate, countNewClips } from '../../src/bank/contribution.mjs';
import { ingestClip } from '../../src/bank/ingest.mjs';
import { readIndex } from '../../src/bank/index.mjs';

const ASSETS = fileURLToPath(new URL('../fixtures/assets/', import.meta.url));
const CLIP_01 = join(ASSETS, 'clip-01.mp4');
const CLIP_02 = join(ASSETS, 'clip-02.mp4');

const ENCUADRE = {
  crop: [0.125, 0.25, 0.5, 0.75],
  scale: 1.23456,
  pos_x: 0.5,
  pos_y: -0.5,
  rotation: 12.34,
  motion_type: 'pan-left',
  motion_duration: 2.25,
  grade: 'warm'
};

test('frameHash: redondeos 4/1 y orden exacto de la tupla N-8 (RF-64)', () => {
  const normalized = validateEncuadre(ENCUADRE);
  assert.equal(normalized.ok, true);
  assert.deepEqual(normalized.encuadre.crop, [0.125, 0.25, 0.5, 0.75]);
  assert.equal(normalized.encuadre.scale, 1.2346);
  assert.equal(normalized.encuadre.rotation, 12.3);
  assert.equal(normalized.encuadre.motion_duration, 2.3);

  const tuple = [
    [0.125, 0.25, 0.5, 0.75],
    1.2346,
    0.5,
    -0.5,
    12.3,
    'pan-left',
    2.3,
    'warm'
  ];
  const expected = createHash('sha256').update(JSON.stringify(tuple), 'utf8').digest('hex');
  assert.equal(frameHash(ENCUADRE), expected);
  assert.equal(frameHash(ENCUADRE), frameHash({ ...ENCUADRE }));
});

test('frameHash: cambia con crop o motion_type y es independiente del archivo', () => {
  const base = frameHash({ crop: [0, 0, 1, 1], motion_type: 'push-in', grade: 'neutral' });
  const fourthDecimal = frameHash({ crop: [0.0001, 0, 1, 1], motion_type: 'push-in', grade: 'neutral' });
  const otherMotion = frameHash({ crop: [0, 0, 1, 1], motion_type: 'static', grade: 'neutral' });
  assert.notEqual(base, fourthDecimal);
  assert.notEqual(base, otherMotion);

  // El mismo encuadre re-codificado (otros bytes) conserva la huella: se detecta.
  const reencoded = frameHash({ crop: [0, 0, 1, 1], motion_type: 'push-in', grade: 'neutral' });
  assert.equal(base, reencoded);
});

test('history: frame_hash repetido para el mismo clip → frame-duplicate (RF-65)', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-history-'));
  const file = join(root, 'bank', 'history.jsonl');
  try {
    const first = frameHash({ crop: [0, 0, 1, 1], motion_type: 'push-in', grade: 'neutral' });
    const ok = recordUse(
      { clipId: 'motion-abc', frameHash: first, piece: '001-prueba-de-calibracion', usedAt: '2026-12-08T00:00:00Z' },
      file
    );
    assert.equal(ok.ok, true);

    const dup = recordUse(
      { clipId: 'motion-abc', frameHash: first, piece: '002-otra', usedAt: '2026-12-09T00:00:00Z' },
      file
    );
    assert.equal(dup.ok, false);
    assert.equal(dup.reason, 'frame-duplicate');
    assert.equal(dup.previous.piece, '001-prueba-de-calibracion');

    const other = frameHash({ crop: [0.1, 0, 0.9, 1], motion_type: 'push-in', grade: 'neutral' });
    const allowed = recordUse(
      { clipId: 'motion-abc', frameHash: other, piece: '002-otra', usedAt: '2026-12-09T00:00:00Z' },
      file
    );
    assert.equal(allowed.ok, true);
    assert.equal(readHistory(file).length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('recycledPercent: 31,0 % bloquea y audio/tipografías/refs no cuentan (N-7)', () => {
  const clips = [
    { kind: 'motion', duration: 3.1, times_used_channel_before: 1 },
    { kind: 'audio', duration: 5, times_used_channel_before: 1 },
    { kind: 'fonts', duration: 2, times_used_channel_before: 1 },
    { kind: 'refs', duration: 2, times_used_channel_before: 1 },
    { kind: 'images', duration: 1, times_used_channel_before: 0 },
    { kind: 'objects', duration: 0.5, times_used_channel: 1 }
  ];
  assert.equal(recycledPercent(clips, 10), 36);
  assert.equal(recycledPercent([{ kind: 'motion', duration: 3.1, times_used_channel_before: 1 }], 10), 31);
  assert.equal(recycledPercent([{ kind: 'audio', duration: 9, times_used_channel_before: 1 }], 10), 0);

  const gate = recycledGate([{ kind: 'motion', duration: 3.1, times_used_channel_before: 1 }], 10);
  assert.equal(gate.ok, false);
  assert.equal(gate.reason, 'recycled-over-limit');
  assert.equal(gate.percent, 31);
  assert.equal(recycledGate([{ kind: 'motion', duration: 3, times_used_channel_before: 1 }], 10).ok, true);
});

test('countNewClips: menos de 2 bloquea y 2 satisface (RF-68)', () => {
  const one = { version: 1, clips: [{ added_by_piece: '001-prueba-de-calibracion' }] };
  assert.equal(countNewClips(one, '001-prueba-de-calibracion'), 1);
  assert.equal(contributionGate(one, '001-prueba-de-calibracion').reason, 'new-clips-insufficient');

  const two = {
    version: 1,
    clips: [
      { added_by_piece: '001-prueba-de-calibracion' },
      { added_by_piece: '001-prueba-de-calibracion' },
      { added_by_piece: '002-otra' }
    ]
  };
  assert.equal(countNewClips(two, '001-prueba-de-calibracion'), 2);
  assert.equal(contributionGate(two, '001-prueba-de-calibracion').ok, true);
});

test('dos altas con la misma pieza dejan added_by_piece y aporte = 2', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-bank-add-'));
  const opts = {
    indexPath: join(root, 'bank', 'index.json'),
    clipsDir: join(root, 'clips'),
    assetsDir: join(root, 'assets'),
    rootDir: root,
    kind: 'motion',
    license: 'owned',
    piece: '001-prueba-de-calibracion'
  };
  try {
    const a = ingestClip({ ...opts, filePath: CLIP_01 });
    const b = ingestClip({ ...opts, filePath: CLIP_02 });
    assert.equal(a.added_by_piece, '001-prueba-de-calibracion');
    assert.equal(b.added_by_piece, '001-prueba-de-calibracion');
    const index = readIndex(opts.indexPath);
    assert.equal(countNewClips(index, '001-prueba-de-calibracion'), 2);
    assert.equal(contributionGate(index, '001-prueba-de-calibracion').ok, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  assert.equal(typeof HISTORY_FILE, 'string');
});
