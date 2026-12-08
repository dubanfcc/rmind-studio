import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PATHS } from '../../src/core/paths.mjs';
import {
  validateIdentity,
  validateVariation,
  REQUIRED_FAMILY_WEIGHTS,
  REQUIRED_VARIANTS
} from '../../src/identity/validate.mjs';

const identity = JSON.parse(readFileSync(join(PATHS.config, 'identity.json'), 'utf8'));

test('identity: 61 tokens y expected_token_count coherente', () => {
  assert.equal(Object.keys(identity.tokens).length, 61);
  assert.equal(identity.expected_token_count, 61);
  assert.deepEqual(validateIdentity(identity), { ok: true, errors: [] });
});

test('identity: 3 familias con todos sus pesos', () => {
  for (const [family, weights] of Object.entries(REQUIRED_FAMILY_WEIGHTS)) {
    const entry = identity.typography.families[family];
    assert.ok(entry, `falta familia ${family}`);
    for (const weight of weights) {
      assert.equal(typeof entry.weights[weight], 'string');
      assert.notEqual(entry.weights[weight], '');
    }
  }
  for (const variant of REQUIRED_VARIANTS) {
    assert.ok(identity.typography.variants[variant], `falta variante ${variant}`);
  }
});

test('identity: formato 9:16 1080x1920', () => {
  assert.deepEqual(identity.format, { aspect: '9:16', width: 1080, height: 1920 });
});

test('identity: rechaza tokens incompletos', () => {
  const broken = structuredClone(identity);
  delete broken.tokens.BACKGROUND_COLOR;
  const result = validateIdentity(broken);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes('expected_token_count')));
});

test('variación: rechaza un peso de tipografía fuera de N-1', () => {
  const result = validateVariation(identity, { typography: { weight: 900 } });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes('peso fuera de N-1')));
});

test('variación: rechaza un motion_type fuera de N-8', () => {
  const result = validateVariation(identity, { frame: { motion_type: 'zoom' } });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes('motion_type fuera de N-8')));
});

test('variación: rechaza un formato fuera de 9:16', () => {
  const result = validateVariation(identity, { frame: { width: 1920, height: 1080 } });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes('width fuera de N-1')));
});

test('variación: acepta valores declarados', () => {
  const result = validateVariation(identity, {
    typography: { family: 'heading', weight: 600, variant: 'heading' },
    frame: { aspect: '9:16', width: 1080, height: 1920, motion_type: 'push-in', rotation: 1.5 }
  });
  assert.deepEqual(result, { ok: true, errors: [] });
});
