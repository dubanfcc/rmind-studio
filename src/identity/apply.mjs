import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PATHS } from '../core/paths.mjs';
import { validateIdentity } from './validate.mjs';

/** Carga y valida el snapshot de identidad de N-1 (`config/identity.json`). */
export function loadIdentity() {
  const identity = JSON.parse(readFileSync(join(PATHS.config, 'identity.json'), 'utf8'));
  const check = validateIdentity(identity);
  if (!check.ok) {
    throw new Error(`config/identity.json inválido: ${check.errors.join('; ')}`);
  }
  return identity;
}

function canonical(identity) {
  return JSON.stringify({
    snapshot_at: identity.snapshot_at,
    tokens: identity.tokens,
    typography: identity.typography,
    format: identity.format
  });
}

function family(identity, role) {
  const variant = identity.typography.variants[role];
  const entry = identity.typography.families[variant.family];
  return {
    family: entry.family,
    weight: variant.weight,
    bold_weight: variant.boldWeight ?? identity.typography.weight_modifiers.bold,
    file: entry.weights[String(variant.weight)]
  };
}

/**
 * Identidad congelada que acompaña a un render (RF-13, RF-9…RF-12): paleta,
 * tipografía y digest del snapshot. Se graba en `render.json` para que el
 * render conserve su identidad aunque el snapshot cambie después.
 */
export function renderIdentity(identity = loadIdentity()) {
  const tokens = identity.tokens;
  return {
    snapshot_at: identity.snapshot_at,
    digest: createHash('sha256').update(canonical(identity), 'utf8').digest('hex'),
    format: {
      width: identity.format.width,
      height: identity.format.height,
      aspect: identity.format.aspect
    },
    palette: {
      background: tokens.BACKGROUND_COLOR,
      background_alt: tokens.BACKGROUND_COLOR_2,
      surface: tokens.SURFACE_COLOR,
      primary: tokens.PRIMARY_COLOR,
      primary_light: tokens.PRIMARY_COLOR_LIGHT,
      primary_soft: tokens.PRIMARY_COLOR_SOFT,
      ink: tokens.TEXT_COLOR,
      ink_dim: tokens.TEXT_COLOR_DIM
    },
    typography: {
      heading: family(identity, 'heading'),
      body: family(identity, 'body'),
      serif: family(identity, 'serif')
    }
  };
}

/** Aplica la identidad a un objeto de escena sin mutar la fuente. */
export function applyIdentity(scene, identity = loadIdentity()) {
  return { ...scene, identity: renderIdentity(identity) };
}
