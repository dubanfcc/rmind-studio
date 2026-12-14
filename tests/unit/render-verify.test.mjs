import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  RENDER_TOLERANCE_S,
  SUBTITLE_TOLERANCE_MS,
  cueOffsetMs,
  readRenderIdentity,
  verifyRenderMeta
} from '../../src/render/verify.mjs';

const base = () => ({
  width: 1080,
  height: 1920,
  video_codec: 'h264',
  audio_codec: 'aac',
  has_audio: true,
  duration_s: 30,
  loudness: { voice_lufs: -16.5, voice_peak_dbtp: -1.0, mix_lufs: -14.5, mix_peak_dbtp: -1.1 },
  subtitle_offset_ms: 0,
  non_black: true,
  non_silent: true
});

test('duración fuera de ±150 ms → render-duration (RF-54, RNF-21)', () => {
  assert.equal(RENDER_TOLERANCE_S, 0.15);
  const late = verifyRenderMeta({ ...base(), duration_s: 30.2 }, { targetDuration: 30 });
  assert.equal(late.ok, false);
  assert.equal(late.reason, 'render-duration');

  const early = verifyRenderMeta({ ...base(), duration_s: 29.7 }, { targetDuration: 30 });
  assert.equal(early.ok, false);
  assert.equal(early.reason, 'render-duration');

  const edge = verifyRenderMeta({ ...base(), duration_s: 30.14 }, { targetDuration: 30 });
  assert.equal(edge.ok, true);
});

test('desfase > 150 ms → render-subtitle-offset (RF-54, N-10)', () => {
  assert.equal(SUBTITLE_TOLERANCE_MS, 150);
  const bad = verifyRenderMeta({ ...base(), subtitle_offset_ms: 200 }, { targetDuration: 30 });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'render-subtitle-offset');

  const edge = verifyRenderMeta({ ...base(), subtitle_offset_ms: 150 }, { targetDuration: 30 });
  assert.equal(edge.ok, true);
});

test('resolución, códec, audio, loudness y pico se verifican', () => {
  assert.equal(verifyRenderMeta({ ...base(), width: 720 }, { targetDuration: 30 }).reason, 'render-resolution');
  assert.equal(verifyRenderMeta({ ...base(), video_codec: 'vp9' }, { targetDuration: 30 }).reason, 'render-video-codec');
  assert.equal(verifyRenderMeta({ ...base(), has_audio: false }, { targetDuration: 30 }).reason, 'render-audio');
  assert.equal(
    verifyRenderMeta({ ...base(), loudness: { ...base().loudness, mix_lufs: -15.6 } }, { targetDuration: 30 }).reason,
    'render-loudness'
  );
  assert.equal(
    verifyRenderMeta({ ...base(), loudness: { ...base().loudness, mix_peak_dbtp: -0.5 } }, { targetDuration: 30 }).reason,
    'render-peak'
  );
  assert.equal(verifyRenderMeta({ ...base(), non_black: false }, { targetDuration: 30 }).reason, 'render-black');
  assert.equal(verifyRenderMeta({ ...base(), non_silent: false }, { targetDuration: 30 }).reason, 'render-silent');
  assert.equal(verifyRenderMeta(base(), { targetDuration: 30 }).ok, true);
});

test('cueOffsetMs compara cue a cue contra words.json', () => {
  const words = [
    { word: 'uno', start: 0, end: 0.5 },
    { word: 'dos', start: 0.5, end: 1.0 }
  ];
  assert.equal(cueOffsetMs(words, words), 0);
  const late = [
    { word: 'uno', start: 0.1, end: 0.6 },
    { word: 'dos', start: 0.5, end: 1.0 }
  ];
  assert.ok(cueOffsetMs(late, words) >= 99 && cueOffsetMs(late, words) <= 101);
  assert.equal(cueOffsetMs([{ word: 'uno', start: 0, end: 0.5 }], words), Infinity);
});

test('un render vigente conserva su identidad aunque cambie el snapshot (RF-13, RNF-19)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-identity-'));
  try {
    const file = join(dir, 'render.json');
    const stored = { snapshot_at: '2026-12-07', digest: 'aaa', palette: { accent: '#F4A261' } };
    writeFileSync(file, JSON.stringify({ render_id: 'r1', identity: stored }));

    // El snapshot de configuración cambia, pero el render lee la identidad que grabó.
    const changed = { snapshot_at: '2027-01-01', digest: 'bbb' };
    assert.deepEqual(readRenderIdentity(file), stored);
    assert.notDeepEqual(readRenderIdentity(file), changed);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
