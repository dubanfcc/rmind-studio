/**
 * Subtítulos base desde `words.json` (RF-48). `words.json` es la única fuente:
 * los cues se agrupan por longitud y duración sin inventar tiempos.
 */

/** Agrupa palabras en cues legibles; respeta los límites de subtítulo. */
export function cuesFromWords(words, { maxChars = 42, maxDuration = 6 } = {}) {
  const cues = [];
  let current = null;

  for (const entry of words) {
    const fits =
      current &&
      `${current.text} ${entry.word}`.length <= maxChars &&
      entry.end - current.start <= maxDuration;
    if (!fits) {
      if (current) cues.push(current);
      current = { start: entry.start, end: entry.end, text: entry.word };
    } else {
      current.text = `${current.text} ${entry.word}`;
      current.end = entry.end;
    }
  }
  if (current) cues.push(current);
  return cues;
}

function srtTime(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = Math.floor(total % 60);
  const millis = Math.round((total - Math.floor(total)) * 1000);
  const pad = (value, size = 2) => String(value).padStart(size, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)},${pad(millis, 3)}`;
}

/** Serializa cues a SRT determinista (LF, numeración desde 1). */
export function toSrt(cues) {
  return cues
    .map(
      (cue, index) =>
        `${index + 1}\n${srtTime(cue.start)} --> ${srtTime(cue.end)}\n${cue.text}\n`
    )
    .join('\n');
}
