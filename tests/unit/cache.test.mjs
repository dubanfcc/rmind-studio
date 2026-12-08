import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cacheDir, cacheLookup, cacheStore } from '../../src/voice/cache.mjs';

function tempCache() {
  return mkdtempSync(join(tmpdir(), 'studio-cache-'));
}

test('cacheLookup: devuelve null si no existe entrada', () => {
  const base = tempCache();
  try {
    const result = cacheLookup('kokoro-local', 'abc123', base);
    assert.equal(result, null);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('cacheStore + cacheLookup: roundtrip con sidecar (N-6)', () => {
  const base = tempCache();
  try {
    const provider = 'kokoro-local';
    const key = 'deadbeef1234567890abcdef1234567890abcdef1234567890abcdef12345678';
    const audioBytes = Buffer.from([0x52, 0x49, 0x46, 0x46]);
    const meta = {
      license_class: 'free-any',
      commercial_use: 'yes',
      provider_origin: 'kokoro-local',
      voice_id: 'em_alex',
      model: 'kokoro-82m'
    };

    cacheStore(provider, key, audioBytes, meta, base);

    const dir = cacheDir(provider, base);
    assert.ok(existsSync(join(dir, `${key}.wav`)));
    assert.ok(existsSync(join(dir, `${key}.json`)));

    const entry = cacheLookup(provider, key, base);
    assert.notEqual(entry, null);
    assert.equal(entry.meta.license_class, 'free-any');
    assert.equal(entry.meta.commercial_use, 'yes');
    assert.equal(entry.meta.provider_origin, 'kokoro-local');

    const storedAudio = readFileSync(entry.audioPath);
    assert.deepEqual(storedAudio, audioBytes);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('cacheLookup: sidecar corrupto devuelve null', () => {
  const base = tempCache();
  try {
    const provider = 'test-provider';
    const key = 'aaa';
    const dir = cacheDir(provider, base);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${key}.wav`), 'audio');
    writeFileSync(join(dir, `${key}.json`), '{invalid json');

    const result = cacheLookup(provider, key, base);
    assert.equal(result, null);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

