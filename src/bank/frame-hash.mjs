import { createHash } from 'node:crypto';

/**
 * Encuadre (N-8): tupla normalizada y huella determinista.
 *
 * `frame_hash` depende SOLO de la tupla de encuadre, nunca de los bytes del
 * archivo. Así, re-exportar o re-codificar el mismo clip no evade la detección
 * de encuadre repetido en el canal (RF-64/RF-65); un encuadre distinto produce
 * otra huella y sí entra.
 */

export const MOTION_TYPES = Object.freeze([
  'static',
  'push-in',
  'pull-out',
  'pan-left',
  'pan-right',
  'pan-up',
  'pan-down'
]);

/** Encuadre neutro para un clip que no declara tratamiento visual. */
export const DEFAULT_ENCUADRE = Object.freeze({
  crop: Object.freeze([0, 0, 1, 1]),
  scale: 1,
  pos_x: 0,
  pos_y: 0,
  rotation: 0,
  motion_type: 'static',
  motion_duration: 0,
  grade: 'neutral'
});

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Redondeo estable a `digits` decimales (4 para geometría, 1 para grados/seg). */
export function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

function readCrop(crop) {
  if (Array.isArray(crop) && crop.length === 4) return crop;
  if (crop && typeof crop === 'object') return [crop.x, crop.y, crop.w, crop.h];
  return null;
}

/**
 * Valida y normaliza la tupla N-8: `crop` con 4 decimales (x,y,w,h),
 * `scale`/`pos_x`/`pos_y` con 4, `rotation`/`motion_duration` con 1.
 */
export function validateEncuadre(input = {}) {
  const merged = { ...DEFAULT_ENCUADRE, ...input };
  const crop = readCrop(merged.crop);
  if (!crop || crop.some((value) => !isNumber(value))) {
    return { ok: false, reason: 'frame-invalid-crop' };
  }
  const [x, y, w, h] = crop;
  if (!(w > 0) || !(h > 0)) return { ok: false, reason: 'frame-invalid-crop' };
  if (!isNumber(merged.scale) || merged.scale <= 0) {
    return { ok: false, reason: 'frame-invalid-scale' };
  }
  if (!isNumber(merged.pos_x) || !isNumber(merged.pos_y)) {
    return { ok: false, reason: 'frame-invalid-position' };
  }
  if (!isNumber(merged.rotation)) return { ok: false, reason: 'frame-invalid-rotation' };
  if (!MOTION_TYPES.includes(merged.motion_type)) {
    return { ok: false, reason: 'frame-invalid-motion' };
  }
  if (!isNumber(merged.motion_duration) || merged.motion_duration < 0) {
    return { ok: false, reason: 'frame-invalid-motion-duration' };
  }
  if (typeof merged.grade !== 'string' || merged.grade.trim() === '') {
    return { ok: false, reason: 'frame-invalid-grade' };
  }

  return {
    ok: true,
    encuadre: {
      crop: [round(x, 4), round(y, 4), round(w, 4), round(h, 4)],
      scale: round(merged.scale, 4),
      pos_x: round(merged.pos_x, 4),
      pos_y: round(merged.pos_y, 4),
      rotation: round(merged.rotation, 1),
      motion_type: merged.motion_type,
      motion_duration: round(merged.motion_duration, 1),
      grade: merged.grade
    }
  };
}

/**
 * Huella compacta de la tupla N-8. Orden fijo:
 * `[crop, scale, pos_x, pos_y, rotation, motion_type, motion_duration, grade]`.
 */
export function frameHash(input = {}) {
  const result = validateEncuadre(input);
  if (!result.ok) {
    const error = new Error(`Encuadre inválido: ${result.reason}`);
    error.code = result.reason;
    throw error;
  }
  const e = result.encuadre;
  const tuple = [e.crop, e.scale, e.pos_x, e.pos_y, e.rotation, e.motion_type, e.motion_duration, e.grade];
  return createHash('sha256').update(JSON.stringify(tuple), 'utf8').digest('hex');
}
