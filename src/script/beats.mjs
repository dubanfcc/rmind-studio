import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseFrontmatter } from '../pieces/layout.mjs';
import { extractBeats } from './claims.mjs';

/** Lee `beats.md` como lista ordenada; `null` si el archivo no existe. */
export function readBeats(pieceDir) {
  const file = join(pieceDir, 'beats.md');
  if (!existsSync(file)) return null;
  const { body } = parseFrontmatter(readFileSync(file, 'utf8'));
  return extractBeats(body);
}

/** Serializa los beats con un encabezado por beat y su duración (RF-27). */
export function serializeBeats(topic, beats = []) {
  let output = `# Beats — ${topic}\n`;
  for (const beat of beats) {
    const duration =
      beat.duration === null || beat.duration === undefined ? '' : ` · ${beat.duration}s`;
    output += `\n## Beat ${beat.index}${duration}\n${beat.text}\n`;
  }
  return output;
}

export function writeBeats(pieceDir, { topic, beats = [] }) {
  writeFileSync(join(pieceDir, 'beats.md'), serializeBeats(topic, beats));
  return beats;
}

/** Hash canónico (JSON compacto, claves fijas) del texto exacto de los beats. */
export function beatsHash(beats = []) {
  const canonical = JSON.stringify(
    beats.map((beat) => ({
      index: beat.index,
      duration: beat.duration === undefined ? null : beat.duration,
      text: beat.text
    }))
  );
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}
