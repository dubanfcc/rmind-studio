import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PATHS } from '../core/paths.mjs';

/**
 * Histórico de `frame_hash` a nivel de canal (N-8, RF-64). Una línea por uso:
 * `{ clip_id, frame_hash, piece, used_at }`. Es de canal, no de pieza.
 */
export const HISTORY_FILE = join(PATHS.bank, 'history.jsonl');

/** Lee el histórico; ignora líneas vacías. */
export function readHistory(file = HISTORY_FILE) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line));
}

export function serializeHistory(records) {
  if (records.length === 0) return '';
  return `${records.map((record) => JSON.stringify(record)).join('\n')}\n`;
}

/** Busca un uso previo del mismo encuadre para el mismo clip (RF-65). */
export function findFrameUse(history, clipId, frameHash) {
  return history.find((record) => record.clip_id === clipId && record.frame_hash === frameHash) ?? null;
}

/**
 * Registra un uso; si ese `frame_hash` ya existe para el `clip_id`, devuelve
 * `frame-duplicate` nombrando el uso previo y no escribe (RF-64/RF-65).
 */
export function recordUse(
  { clipId, frameHash, piece, usedAt = new Date().toISOString() },
  file = HISTORY_FILE
) {
  const history = readHistory(file);
  const previous = findFrameUse(history, clipId, frameHash);
  if (previous) {
    return { ok: false, reason: 'frame-duplicate', previous };
  }
  const record = { clip_id: clipId, frame_hash: frameHash, piece, used_at: usedAt };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, serializeHistory([...history, record]));
  return { ok: true, record };
}
