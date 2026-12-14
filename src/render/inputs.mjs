import { createHash } from 'node:crypto';
import { isAbsolute, join } from 'node:path';
import { validateLicense } from '../bank/license.mjs';
import { validateProvenance } from '../bank/provenance.mjs';
import { findById } from '../bank/index.mjs';
import { MOTION_TYPES } from '../identity/validate.mjs';
import { PATHS } from '../core/paths.mjs';

function round(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(Number(value) * factor) / factor;
}

/**
 * Tupla de encuadre (N-8) de un clip del banco. Si el índice no la declara se
 * deriva de forma determinista del `clip_id`: el render nunca inventa una ruta
 * ni un encuadre distinto entre ejecuciones (RF-56).
 */
export function frameForClip(clip) {
  const declared = clip?.frame;
  if (declared && typeof declared === 'object') {
    return {
      crop: {
        x: round(declared.crop?.x ?? 0, 4),
        y: round(declared.crop?.y ?? 0, 4),
        w: round(declared.crop?.w ?? 1, 4),
        h: round(declared.crop?.h ?? 1, 4)
      },
      scale: round(declared.scale ?? 1, 4),
      pos_x: round(declared.pos_x ?? 0, 4),
      pos_y: round(declared.pos_y ?? 0, 4),
      rotation: round(declared.rotation ?? 0, 1),
      motion_type: MOTION_TYPES.includes(declared.motion_type) ? declared.motion_type : 'static',
      motion_duration: round(declared.motion_duration ?? 1.5, 1),
      grade: typeof declared.grade === 'string' && declared.grade !== '' ? declared.grade : 'identity'
    };
  }

  const digest = createHash('sha256').update(String(clip?.id ?? '')).digest();
  const motion = MOTION_TYPES[digest[0] % MOTION_TYPES.length];
  // Encuadre de relleno: centro, sin recorte, con un movimiento estable por id.
  return {
    crop: { x: 0, y: 0, w: 1, h: 1 },
    scale: 1,
    pos_x: 0,
    pos_y: 0,
    rotation: 0,
    motion_type: motion,
    motion_duration: 1.5,
    grade: 'identity'
  };
}

/** IDs de los clips visuales aportados por una pieza (audio/fuentes quedan fuera). */
export function selectPieceClipIds(index, piece) {
  return (index?.clips ?? [])
    .filter((clip) => clip?.kind === 'motion' && clip.added_by_piece === piece)
    .map((clip) => clip.id);
}

function clipFile(clip) {
  const first = Array.isArray(clip.files) ? clip.files[0] : null;
  if (!first) return null;
  return isAbsolute(first) ? first : join(PATHS.root, first);
}

/** Composición de la escena común a ambos motores (RF-53). */
export function buildScene({
  renderId,
  engine,
  duration_s,
  title,
  audio,
  words,
  clips,
  identity,
  fps = 30
}) {
  return {
    render_id: renderId,
    engine,
    format: { width: 1080, height: 1920, fps },
    duration_s: round(duration_s, 3),
    title,
    audio,
    words: words.map((word) => ({
      word: word.word,
      start: round(word.start, 3),
      end: round(word.end, 3)
    })),
    clips,
    identity
  };
}

/**
 * Resuelve los insumos visuales por `clip_id` (RF-56). Un id inexistente o un
 * clip bloqueado (licencia/procedencia/archivo) detiene la pieza antes de
 * renderizar (RF-57). No acepta rutas manuales por pieza.
 */
export function resolveInputs({ index, piece, clipIds } = {}) {
  const ids = Array.isArray(clipIds) && clipIds.length > 0 ? clipIds : selectPieceClipIds(index, piece);
  const clips = [];

  for (const id of ids) {
    const clip = findById(index ?? { clips: [] }, id);
    if (!clip) {
      return {
        ok: false,
        reason: 'clip-missing',
        clip_id: id,
        message: `El clip_id "${id}" no existe en el banco.`
      };
    }

    const license = validateLicense(clip.license);
    if (!license.ok) {
      return {
        ok: false,
        reason: 'clip-blocked',
        clip_id: id,
        message: `El clip_id "${id}" está bloqueado: ${license.reason}.`
      };
    }

    const provenance = validateProvenance({ license: clip.license, provenance: clip.provenance });
    if (!provenance.ok) {
      return {
        ok: false,
        reason: 'clip-blocked',
        clip_id: id,
        message: `El clip_id "${id}" está bloqueado: ${provenance.reason}.`
      };
    }

    const file = clipFile(clip);
    if (!file) {
      return {
        ok: false,
        reason: 'clip-blocked',
        clip_id: id,
        message: `El clip_id "${id}" no tiene archivo disponible en el banco.`
      };
    }

    clips.push({
      id: clip.id,
      kind: clip.kind,
      license: clip.license,
      credit: clip.credit ?? null,
      duration: clip.duration ?? null,
      file,
      frame: frameForClip(clip)
    });
  }

  return { ok: true, clips };
}
