/**
 * Metraje reciclado (N-7, RF-66/RF-67/RF-69).
 *
 * Numerador: segundos de recursos VISUALES ya usados en el canal antes de esta
 * pieza (`times_used_channel > 0`). Denominador: duración total de la pieza.
 * Música/SFX (audio), tipografías y refs nunca cuentan. Redondeo a 1 decimal;
 * se bloquea por encima de 30,0 %.
 */

const VISUAL_KINDS = new Set(['images', 'objects', 'motion']);
export const RECYCLED_LIMIT = 30.0;

export function isVisualClip(clip) {
  return VISUAL_KINDS.has(clip?.kind);
}

function usedBefore(clip) {
  const value = clip?.times_used_channel_before ?? clip?.times_used_channel ?? 0;
  return Number(value) > 0;
}

/** Porcentaje de metraje reciclado, redondeado a 1 decimal (N-7). */
export function recycledPercent(clips = [], duration = 0) {
  if (!(Number(duration) > 0)) return 0;
  const numerator = clips
    .filter((clip) => isVisualClip(clip) && usedBefore(clip))
    .reduce((total, clip) => total + (Number(clip.duration) || 0), 0);
  return Math.round((numerator / Number(duration)) * 1000) / 10;
}

/** Gate de reciclado: supera 30,0 % → `recycled-over-limit` con el valor. */
export function recycledGate(clips, duration) {
  const percent = recycledPercent(clips, duration);
  if (percent > RECYCLED_LIMIT) {
    return { ok: false, reason: 'recycled-over-limit', percent };
  }
  return { ok: true, percent };
}
