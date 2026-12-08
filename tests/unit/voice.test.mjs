import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalizeText, cacheKey, textHash, chunkText } from '../../src/voice/normalize.mjs';
import { chainForMode, resolveVoice } from '../../src/voice/chain.mjs';
import { canReproduceVoice, licenseSkipReason, publicationLicenseReason } from '../../src/voice/license.mjs';

test('normalizeText: N-6 reglas exactas', () => {
  assert.equal(normalizeText('  Hello   World!  '), 'hello world');
  assert.equal(normalizeText('\u201Cquoted\u201D'), '"quoted"');
  assert.equal(normalizeText('dash\u2014here'), 'dash-here');
  assert.equal(normalizeText('arrow\u2192go'), 'arrow-go');
  assert.equal(normalizeText('keep 123 numbers'), 'keep 123 numbers');
  assert.equal(normalizeText('trailing...!!!'), 'trailing');
});

test('cacheKey: sha256 incluye provider para aislar eslabones (N-6)', () => {
  const norm = normalizeText('texto prueba');
  const k1 = cacheKey('kokoro-local', norm, 'em_alex', 'kokoro-82m');
  const k2 = cacheKey('elevenlabs-paid', norm, 'em_alex', 'kokoro-82m');
  assert.notEqual(k1, k2);
  assert.equal(typeof k1, 'string');
  assert.equal(k1.length, 64);
});

test('cacheKey: idempotente mismo input', () => {
  const norm = normalizeText('hola mundo');
  const a = cacheKey('kokoro-local', norm, 'em_alex', 'kokoro-82m');
  const b = cacheKey('kokoro-local', norm, 'em_alex', 'kokoro-82m');
  assert.equal(a, b);
});

test('textHash: sha256 del texto original', () => {
  const h = textHash('Hola Mundo');
  assert.equal(h.length, 64);
  assert.equal(textHash('Hola Mundo'), h);
});

test('chunkText: sin límite devuelve un fragmento', () => {
  assert.deepEqual(chunkText('texto corto', null), ['texto corto']);
  assert.deepEqual(chunkText('texto corto', 0), ['texto corto']);
  assert.deepEqual(chunkText('texto corto', 1000), ['texto corto']);
});

test('chunkText: trocea en frontera de frase (N-5)', () => {
  const text = 'Primera frase. Segunda frase larga. Tercera.';
  const chunks = chunkText(text, 30);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) {
    assert.ok(c.length <= 35); // tolerancia por palabra indivisible
  }
  assert.equal(chunks.join(' '), text);
});

test('chunkText: vacío devuelve []', () => {
  assert.deepEqual(chunkText('', 100), []);
  assert.deepEqual(chunkText('   ', 100), []);
});

test('chainForMode: N-4 cadenas exactas, ElevenLabs free solo en test', () => {
  assert.deepEqual(chainForMode('production'), [
    'elevenlabs-paid',
    'fish-s3-pro',
    'fish-s3-pro-free',
    'kokoro-local'
  ]);
  assert.deepEqual(chainForMode('test'), [
    'elevenlabs-free',
    'fish-s3-pro-free',
    'kokoro-local',
    'elevenlabs-paid',
    'fish-s3-pro'
  ]);
  assert.ok(!chainForMode('production').includes('elevenlabs-free'));
  assert.ok(chainForMode('test').includes('elevenlabs-free'));
});

test('licencia: `no` y `unconfirmed` bloquean la publicación (RF-43)', () => {
  assert.equal(publicationLicenseReason('no'), 'voice-test-only-provider');
  assert.equal(publicationLicenseReason('unconfirmed'), 'voice-license-unconfirmed');
  assert.equal(publicationLicenseReason('yes'), null);
  // En production el salto de licencia usa el motivo de N-4.
  assert.equal(licenseSkipReason('unconfirmed', false), 'unconfirmed-license');
  assert.equal(licenseSkipReason('unconfirmed', true), null);
});

test('kind=cloned: solo eslabones de clonación; Kokoro no sustituye la voz (RF-34)', () => {
  assert.equal(canReproduceVoice('kokoro-local', 'cloned'), false);
  assert.equal(canReproduceVoice('elevenlabs-paid', 'cloned'), true);
  assert.equal(canReproduceVoice('fish-s3-pro', 'cloned'), true);
  assert.equal(canReproduceVoice('kokoro-local', 'preset'), true);
});

test('resolveVoice: kind=cloned salta Kokoro con unsupported-voice sin sintetizar (RF-34/RF-36)', () => {
  const pieceDir = mkdtempSync(join(tmpdir(), 'studio-voice-'));
  try {
    const voicesConfig = {
      brand_voice: { voice_id: 'em_alex', kind: 'cloned' },
      providers: {
        'elevenlabs-paid': { model: 'eleven_multilingual_v2', license_class: 'commercial-ok', commercial_use: 'yes' },
        'fish-s3-pro': { model: 's3-pro', license_class: 'commercial-ok', commercial_use: 'yes' },
        'fish-s3-pro-free': { model: 's3-pro-free', license_class: 'unconfirmed', commercial_use: 'unconfirmed' },
        'kokoro-local': { model: 'kokoro-82m', license_class: 'free-any', commercial_use: 'yes' },
        'elevenlabs-free': { model: 'eleven_multilingual_v2', license_class: 'test-only', commercial_use: 'no' }
      }
    };

    let threw = null;
    try {
      resolveVoice({
        pieceDir,
        pieceId: '001-clonada',
        mode: 'production',
        text: 'texto único para prueba de voz clonada sin caché 7f3a',
        voiceId: 'em_alex',
        outPath: join(pieceDir, 'voice', 'audio.wav'),
        voicesConfig,
        budgetConfig: { monthly_cap_usd: 0, overrides: [] }
      });
    } catch (error) {
      threw = error;
    }

    assert.equal(threw?.code, 'no-valid-voice');
    const lines = readFileSync(join(pieceDir, 'voice', 'voice.log'), 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line));
    const kokoroSkip = lines.find(
      (line) => line.kind === 'skip' && line.provider === 'kokoro-local' && line.reason === 'unsupported-voice'
    );
    assert.ok(kokoroSkip, 'Kokoro debe saltar con unsupported-voice');
    assert.ok(
      lines.every((line) => line.kind !== 'synthesis'),
      'no debe registrarse síntesis que sustituya la voz clonada'
    );
  } finally {
    rmSync(pieceDir, { recursive: true, force: true });
  }
});

