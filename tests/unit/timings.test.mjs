import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  alignWords,
  coverage,
  normalizeWord,
  readWords,
  scriptHash,
  scriptTokens,
  serializeWords,
  writeWords
} from '../../src/audio/words.mjs';
import { cuesFromWords, toSrt } from '../../src/gate/publish.mjs';

const SCRIPT =
  'Abrimos con una pregunta que rompe el ruido.\n\n' +
  'Explicamos el hábito mínimo y su efecto en el ánimo.';

// Fixture de alineación real (faster-whisper tiny sobre voice/audio.wav).
const TIMED = [
  { word: 'Abrimos', start: 0.0, end: 0.42 },
  { word: 'con', start: 0.42, end: 0.66 },
  { word: 'una', start: 0.66, end: 0.82 },
  { word: 'pregunta', start: 0.82, end: 1.26 },
  { word: 'que', start: 1.26, end: 1.52 },
  { word: 'rompe', start: 1.52, end: 1.86 },
  { word: 'el', start: 1.86, end: 2.02 },
  { word: 'ruido.', start: 2.02, end: 2.4 },
  { word: 'Explicamos', start: 2.82, end: 3.32 },
  { word: 'el', start: 3.32, end: 3.54 },
  { word: 'hábito', start: 3.54, end: 3.82 },
  { word: 'mínimo', start: 3.82, end: 4.16 },
  { word: 'y', start: 4.16, end: 4.5 },
  { word: 'su', start: 4.5, end: 4.62 },
  { word: 'efecto', start: 4.62, end: 4.94 },
  { word: 'en', start: 4.94, end: 5.14 },
  { word: 'el', start: 5.14, end: 5.24 },
  { word: 'ánimo.', start: 5.24, end: 5.52 }
];

test('scriptTokens: 18 palabras del guion en orden, sin puntuación interna', () => {
  const tokens = scriptTokens(SCRIPT);
  assert.equal(tokens.length, 18);
  assert.equal(tokens[0].norm, 'abrimos');
  assert.equal(tokens[7].norm, 'ruido');
  assert.equal(tokens[17].norm, 'ánimo');
});

test('coverage: acepta el fixture alineado (RF-45/RF-46)', () => {
  const result = coverage(TIMED, scriptTokens(SCRIPT), { duration_s: 5.547 });
  assert.equal(result.ok, true);
});

test('coverage: una palabra menos → timings-incomplete (RF-47)', () => {
  const missing = TIMED.filter((entry) => entry.word !== 'mínimo');
  const result = coverage(missing, scriptTokens(SCRIPT), { duration_s: 5.547 });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'timings-incomplete');
});

test('coverage: solape y fuera de rango se rechazan', () => {
  const overlap = TIMED.map((entry) => ({ ...entry }));
  overlap[1] = { ...overlap[1], start: 0.3 };
  assert.equal(coverage(overlap, scriptTokens(SCRIPT), { duration_s: 5.547 }).reason, 'timings-overlap');

  const late = TIMED.map((entry) => ({ ...entry }));
  late[17] = { ...late[17], start: 5.6, end: 5.9 };
  assert.equal(
    coverage(late, scriptTokens(SCRIPT), { duration_s: 5.547 }).reason,
    'timings-out-of-range'
  );
});

test('alignWords: casa guion y transcripción y rechaza faltantes', () => {
  const ok = alignWords(scriptTokens(SCRIPT), TIMED);
  assert.equal(ok.ok, true);
  assert.equal(ok.words.length, 18);
  assert.equal(ok.words[0].start, 0);
  assert.equal(ok.words[17].end, 5.52);

  const dropped = TIMED.filter((entry) => entry.word !== 'efecto');
  const bad = alignWords(scriptTokens(SCRIPT), dropped);
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'timings-incomplete');
});

test('determinismo: serializeWords es canónico y readWords redondea a 3 decimales', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-timings-'));
  try {
    assert.equal(serializeWords(TIMED), serializeWords(TIMED.map((entry) => ({ ...entry }))));
    writeWords(dir, TIMED);
    const first = readFileSync(join(dir, 'words.json'), 'utf8');
    writeWords(dir, TIMED);
    const second = readFileSync(join(dir, 'words.json'), 'utf8');
    assert.equal(first, second);
    assert.deepEqual(readWords(dir), TIMED);
    assert.equal(first.includes('"start": 0.42'), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('guion cambiado cambia el hash que ata words.json (RF-47)', () => {
  const base = scriptHash(SCRIPT);
  assert.notEqual(base, scriptHash(SCRIPT.replace('mínimo', 'máximo')));
  assert.equal(base, scriptHash(`${SCRIPT}`));
});

test('normalizeWord: quita puntuación de borde y conserva acentos', () => {
  assert.equal(normalizeWord('¡Ánimo!'), 'ánimo');
  assert.equal(normalizeWord('«ruido»'), 'ruido');
});

test('subtítulos base: cues desde words.json y SRT determinista (RF-48)', () => {
  const cues = cuesFromWords(TIMED, { maxChars: 30 });
  assert.ok(cues.length >= 2);
  for (let index = 1; index < cues.length; index += 1) {
    assert.ok(cues[index].start >= cues[index - 1].end);
  }
  const srt = toSrt(cues);
  assert.match(srt, /^1\n00:00:00,000 --> /);
  assert.match(srt, /\n2\n/);
  assert.equal(srt, toSrt(cues));
});
