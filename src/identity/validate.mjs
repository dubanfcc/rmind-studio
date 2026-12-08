/** Pesos obligatorios por familia en el snapshot de N-1. */
export const REQUIRED_FAMILY_WEIGHTS = Object.freeze({
  heading: [400, 500, 600, 700],
  body: [400, 500, 600, 700],
  serif: [600, 700]
});

/** Variantes tipográficas obligatorias. */
export const REQUIRED_VARIANTS = Object.freeze([
  'serif',
  'headingL',
  'heading',
  'subtitle',
  'body',
  'bodyS'
]);

/** `motion_type` admitidos por la tupla de encuadre (N-8). */
export const MOTION_TYPES = Object.freeze([
  'static',
  'push-in',
  'pull-out',
  'pan-left',
  'pan-right',
  'pan-up',
  'pan-down'
]);

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function hasDecimals(value, decimals) {
  const factor = 10 ** decimals;
  return Math.abs(Math.round(value * factor) - value * factor) < 1e-6;
}

/**
 * Valida la integridad de `config/identity.json` (RF-10, RNF-18):
 * campos obligatorios, 61 tokens, 3 familias con todos sus pesos, variantes,
 * modificadores y formato 1080×1920.
 */
export function validateIdentity(identity) {
  const errors = [];

  if (!identity || typeof identity !== 'object') {
    return { ok: false, errors: ['identity no es un objeto'] };
  }

  if (!isNonEmptyString(identity.snapshot_at)) errors.push('falta snapshot_at');
  if (!isNonEmptyString(identity.source_note)) errors.push('falta source_note');

  if (!Number.isInteger(identity.expected_token_count) || identity.expected_token_count < 1) {
    errors.push('expected_token_count inválido');
  }

  if (!identity.tokens || typeof identity.tokens !== 'object') {
    errors.push('falta tokens');
  } else {
    const count = Object.keys(identity.tokens).length;
    if (count !== identity.expected_token_count) {
      errors.push(`tokens=${count} no coincide con expected_token_count=${identity.expected_token_count}`);
    }
  }

  const typography = identity.typography;
  if (!typography || typeof typography !== 'object') {
    errors.push('falta typography');
  } else {
    for (const [family, weights] of Object.entries(REQUIRED_FAMILY_WEIGHTS)) {
      const entry = typography.families?.[family];
      if (!entry || !isNonEmptyString(entry.family)) {
        errors.push(`familia ${family} ausente`);
        continue;
      }
      for (const weight of weights) {
        if (!isNonEmptyString(entry.weights?.[weight])) {
          errors.push(`familia ${family} sin peso ${weight}`);
        }
      }
    }
    for (const variant of REQUIRED_VARIANTS) {
      if (!typography.variants?.[variant]) errors.push(`variante ${variant} ausente`);
    }
    if (typography.weight_modifiers?.bold !== 600) {
      errors.push('weight_modifiers.bold debe ser 600');
    }
    if (typography.weight_modifiers?.extrabold !== 700) {
      errors.push('weight_modifiers.extrabold debe ser 700');
    }
  }

  const format = identity.format;
  if (
    !format ||
    format.aspect !== '9:16' ||
    format.width !== 1080 ||
    format.height !== 1920
  ) {
    errors.push('formato distinto de 9:16 1080×1920');
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Valida una variación declarada por una pieza (RF-11, RF-12).
 * Solo admite valores ya presentes en N-1 (tipografía) o en la tupla N-8.
 */
export function validateVariation(identity, variation = {}) {
  const errors = [];
  const typography = identity?.typography ?? {};
  const tokens = identity?.tokens ?? {};
  const format = identity?.format ?? {};

  const familyKeys = new Set(Object.keys(typography.families ?? {}));
  const familyNames = new Set(
    Object.values(typography.families ?? {}).map((entry) => entry.family)
  );
  const declaredWeights = new Set();
  for (const entry of Object.values(typography.families ?? {})) {
    for (const weight of Object.keys(entry.weights ?? {})) declaredWeights.add(Number(weight));
  }
  const variants = new Set(Object.keys(typography.variants ?? {}));

  if (variation.typography !== undefined) {
    const typo = variation.typography;
    if (!typo || typeof typo !== 'object') {
      errors.push('typography inválida');
    } else {
      if (
        typo.family !== undefined &&
        !familyKeys.has(typo.family) &&
        !familyNames.has(typo.family)
      ) {
        errors.push(`familia fuera de N-1: ${typo.family}`);
      }
      if (typo.weight !== undefined && !declaredWeights.has(Number(typo.weight))) {
        errors.push(`peso fuera de N-1: ${typo.weight}`);
      }
      if (typo.variant !== undefined && !variants.has(typo.variant)) {
        errors.push(`variante fuera de N-1: ${typo.variant}`);
      }
      if (typo.token !== undefined && !(typo.token in tokens)) {
        errors.push(`token fuera de N-1: ${typo.token}`);
      }
    }
  }

  if (variation.frame !== undefined) {
    const frame = variation.frame;
    if (!frame || typeof frame !== 'object') {
      errors.push('frame inválido');
    } else {
      if (frame.aspect !== undefined && frame.aspect !== format.aspect) {
        errors.push(`aspect fuera de N-1: ${frame.aspect}`);
      }
      if (frame.width !== undefined && frame.width !== format.width) {
        errors.push(`width fuera de N-1: ${frame.width}`);
      }
      if (frame.height !== undefined && frame.height !== format.height) {
        errors.push(`height fuera de N-1: ${frame.height}`);
      }

      for (const [field, decimals] of [
        ['scale', 4],
        ['pos_x', 4],
        ['pos_y', 4],
        ['rotation', 1],
        ['motion_duration', 1]
      ]) {
        if (frame[field] === undefined) continue;
        const value = Number(frame[field]);
        if (!Number.isFinite(value)) {
          errors.push(`${field} no es numérico`);
        } else if (!hasDecimals(value, decimals)) {
          errors.push(`${field} excede ${decimals} decimales`);
        }
      }

      if (frame.crop !== undefined) {
        if (!frame.crop || typeof frame.crop !== 'object') {
          errors.push('crop inválido');
        } else {
          for (const key of ['x', 'y', 'w', 'h']) {
            const value = Number(frame.crop[key]);
            if (!Number.isFinite(value) || !hasDecimals(value, 4)) {
              errors.push(`crop.${key} debe tener 4 decimales`);
            }
          }
        }
      }

      if (frame.motion_type !== undefined && !MOTION_TYPES.includes(frame.motion_type)) {
        errors.push(`motion_type fuera de N-8: ${frame.motion_type}`);
      }
      if (frame.grade !== undefined && !isNonEmptyString(frame.grade)) {
        errors.push('grade vacío');
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
