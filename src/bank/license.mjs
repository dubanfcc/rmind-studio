/**
 * Licencias admitidas (N-2, RF-59). Enum cerrado: cualquier otro valor, vacío
 * o ausente bloquea el recurso. `credit` solo es obligatorio en las filas que
 * N-2 marca como tales.
 */
export const LICENSES = Object.freeze([
  'generated',
  'public-domain',
  'cc-by',
  'cc-by-sa',
  'cc0',
  'licensed-library',
  'owned'
]);

/** Licencias cuya fila de N-2 exige crédito visible (RF-59/RF-62). */
const CREDIT_REQUIRED = new Set(['cc-by', 'cc-by-sa', 'licensed-library']);

/** Categorías del banco (RF-58). */
export const KINDS = Object.freeze(['images', 'objects', 'motion', 'audio', 'fonts', 'refs']);

/** true si la licencia exige `credit` según N-2. */
export function creditRequired(license) {
  return CREDIT_REQUIRED.has(license);
}

/** Valida que `license` pertenezca al enum de N-2 (RF-59). */
export function validateLicense(license) {
  if (typeof license !== 'string' || license.trim() === '' || !LICENSES.includes(license)) {
    return { ok: false, reason: 'license-invalid' };
  }
  return { ok: true, license };
}

/** Valida la categoría del banco (RF-58). */
export function validateKind(kind) {
  return KINDS.includes(kind) ? { ok: true, kind } : { ok: false, reason: 'kind-invalid' };
}
