/**
 * Política de licencia de la cadena de voz (N-3, N-4). `commercial_use` decide
 * la publicación: `yes` permite, `no` prohíbe siempre, `unconfirmed` no permite
 * hasta confirmarse.
 */

/** Motivo de salto de licencia en `production`, o `null` si el eslabón pasa el filtro. */
export function licenseSkipReason(commercialUse, confirmedCommercial = false) {
  if (commercialUse === 'yes') return null;
  if (commercialUse === 'no') return null; // `no` no pertenece a la cadena de producción
  if (commercialUse === 'unconfirmed' && !confirmedCommercial) return 'unconfirmed-license';
  return null;
}

/** Motivo de bloqueo de publicación por licencia (RF-43), o `null` si es publicable. */
export function publicationLicenseReason(commercialUse) {
  if (commercialUse === 'yes') return null;
  if (commercialUse === 'no') return 'voice-test-only-provider';
  return 'voice-license-unconfirmed';
}

/** Motivo heredado de una entrada de caché en `production` (N-6). */
export function cacheLicenseSkipReason(meta) {
  return licenseSkipReason(meta?.commercial_use, Boolean(meta?.confirmed_commercial));
}

/** Capacidad de clonación por eslabón (RF-34). Kokoro solo reproduce sus voces. */
export function canReproduceVoice(providerId, kind) {
  if (kind !== 'cloned') return true;
  return providerId === 'elevenlabs-paid' || providerId === 'elevenlabs-free' || providerId.startsWith('fish');
}
