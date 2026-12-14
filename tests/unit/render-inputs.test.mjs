import test from 'node:test';
import assert from 'node:assert/strict';
import { frameForClip, resolveInputs, selectPieceClipIds } from '../../src/render/inputs.mjs';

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

test('la tupla de encuadre se deriva del clip_id y es determinista (RF-56, N-8)', () => {
  const index = { version: 1, clips: [clip()] };
  const first = resolveInputs({ index, piece: '001-prueba-de-calibracion' });
  const second = resolveInputs({ index, piece: '001-prueba-de-calibracion' });
  assert.equal(first.ok, true);
  assert.deepEqual(first.clips[0].frame, second.clips[0].frame);
  assert.match(first.clips[0].frame.motion_type, /^(static|push-in|pull-out|pan-left|pan-right|pan-up|pan-down)$/);
  assert.equal(first.clips[0].frame.grade, 'identity');
  assert.deepEqual(first.clips[0].frame.crop, { x: 0, y: 0, w: 1, h: 1 });
});

test('solo se consumen los clips visuales aportados por la pieza (RF-56)', () => {
  const index = {
    version: 1,
    clips: [
      clip(),
      clip({ id: 'motion-otra', added_by_piece: '002-otra' }),
      clip({ id: 'audio-1', kind: 'audio' })
    ]
  };
  assert.deepEqual(selectPieceClipIds(index, '001-prueba-de-calibracion'), ['motion-ok']);
});

test('un clip_id inexistente o sin archivo detiene la pieza (RF-57)', () => {
  const index = { version: 1, clips: [clip()] };
  const missing = resolveInputs({ index, piece: 'x', clipIds: ['ghost'] });
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'clip-missing');

  const noFile = resolveInputs({ index: { version: 1, clips: [clip({ files: [] })] }, piece: 'x' });
  assert.equal(noFile.ok, false);
  assert.equal(noFile.reason, 'clip-blocked');
  assert.equal(noFile.clip_id, 'motion-ok');
});

test('una tupla declarada se respeta y se redondea a la precisión de N-8', () => {
  const frame = frameForClip({
    id: 'x',
    frame: {
      crop: { x: 0.123456, y: 0, w: 1, h: 1 },
      scale: 1.234567,
      rotation: 2.345,
      motion_type: 'push-in',
      motion_duration: 2.345,
      grade: 'warm'
    }
  });
  assert.equal(frame.crop.x, 0.1235);
  assert.equal(frame.scale, 1.2346);
  assert.equal(frame.rotation, 2.3);
  assert.equal(frame.motion_duration, 2.3);
  assert.equal(frame.motion_type, 'push-in');
  assert.equal(frame.grade, 'warm');
});
