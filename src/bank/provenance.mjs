/**
 * `provenance` obligatoria (RF-60, RF-70). Todo recurso guarda al menos los
 * booleanos `ai_generated` y `contains_real_person`; `generated` exige además
 * un detalle de origen no vacío.
 */

/** Campos libres que acreditan el origen de un recurso sintético. */
const DETAIL_FIELDS = ['tool', 'date', 'prompt_hash', 'note', 'source'];

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Materializa `provenance` con la forma cerrada del índice (RF-63): booleanos
 * siempre presentes y el resto `null` si falta. Un string se toma como `note`.
 */
export function normalizeProvenance(input = {}) {
  const source = typeof input === 'string' ? { note: input } : { ...(input ?? {}) };
  return {
    ai_generated: Boolean(source.ai_generated),
    contains_real_person: Boolean(source.contains_real_person),
    tool: source.tool ?? null,
    date: source.date ?? null,
    prompt_hash: source.prompt_hash ?? null,
    note: source.note ?? null,
    source: source.source ?? null
  };
}

/** true si hay algún detalle de origen no vacío. */
export function hasProvenanceDetail(provenance) {
  return DETAIL_FIELDS.some((field) => text(provenance[field]) !== '');
}

/**
 * Reglas de provenance de RF-60/RF-70:
 * - `ai_generated && contains_real_person` → `real-person-generated`.
 * - `contains_real_person` solo con `owned` o `licensed-library` y con fuente.
 * - `license = generated` exige un detalle de origen no vacío.
 */
export function validateProvenance({ license, provenance }) {
  const normalized = normalizeProvenance(provenance);

  if (normalized.ai_generated && normalized.contains_real_person) {
    return { ok: false, reason: 'real-person-generated' };
  }
  if (normalized.contains_real_person) {
    if (license !== 'owned' && license !== 'licensed-library') {
      return { ok: false, reason: 'real-person-license' };
    }
    if (text(normalized.source) === '') {
      return { ok: false, reason: 'real-person-source-missing' };
    }
  }
  if (license === 'generated' && !hasProvenanceDetail(normalized)) {
    return { ok: false, reason: 'provenance-missing' };
  }
  return { ok: true, provenance: normalized };
}
