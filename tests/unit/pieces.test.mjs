import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertUniqueSlug,
  buildPieceId,
  listPieceIds,
  nextNumber,
  slugify
} from '../../src/pieces/slug.mjs';

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'studio-pieces-'));
}

test('slugify: kebab-case sin acentos', () => {
  assert.equal(slugify('Prueba de calibración'), 'prueba-de-calibracion');
  assert.equal(slugify('  Ñandú  y  Más! '), 'nandu-y-mas');
  assert.equal(slugify('***'), '');
});

test('nextNumber y buildPieceId', () => {
  const dir = tempDir();
  try {
    assert.equal(nextNumber(dir), 1);
    mkdirSync(join(dir, '001-uno'));
    mkdirSync(join(dir, '007-siete'));
    assert.equal(nextNumber(dir), 8);
    assert.equal(buildPieceId(8, 'ocho'), '008-ocho');
    assert.deepEqual(listPieceIds(dir), ['001-uno', '007-siete']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('assertUniqueSlug rechaza un slug existente', () => {
  const dir = tempDir();
  try {
    mkdirSync(join(dir, '001-prueba-de-calibracion'));
    assert.throws(() => assertUniqueSlug(dir, 'prueba-de-calibracion'), /Slug duplicado/);
    assert.doesNotThrow(() => assertUniqueSlug(dir, 'otro-tema'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
