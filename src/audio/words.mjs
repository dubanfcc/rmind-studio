import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Signos que rodean una palabra y no cuentan para la cobertura (RF-46/RF-47). */
const EDGE_PUNCT = /^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu;

/** Normaliza una palabra solo para comparar guion y transcripción. */
export function normalizeWord(word) {
  return String(word).toLowerCase().replace(EDGE_PUNCT, '');
}

/**
 * Tokens del texto exacto de los beats, en orden (RF-45). `word` conserva la
 * grafía del guion; `norm` sirve para casar con la transcripción del alineador.
 */
export function scriptTokens(text) {
  return String(text)
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word !== '')
    .map((word) => ({ word, norm: normalizeWord(word) }))
    .filter((token) => token.norm !== '');
}

/** Hash canónico del texto del guion: detecta guion cambiado (RF-47). */
export function scriptHash(text) {
  return createHash('sha256').update(String(text), 'utf8').digest('hex');
}

/** Hash del audio de la pieza: invalida timings si el WAV cambia. */
export function audioHash(audioPath) {
  return createHash('sha256').update(readFileSync(audioPath)).digest('hex');
}

/**
 * Casamiento forzado: asigna a cada token del guion el tiempo del token de la
 * transcripción con el que casa por subsecuencia común (mismo orden). Un token
 * del guion sin correspondencia invalida el par voz/timings (RF-47).
 */
export function alignWords(expected, timed) {
  const hyp = (timed ?? []).map((entry) => ({ ...entry, norm: normalizeWord(entry.word) }));
  const n = expected.length;
  const m = hyp.length;
  const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i][j] =
        expected[i].norm === hyp[j].norm
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const words = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (expected[i].norm === hyp[j].norm) {
      words.push({
        word: expected[i].word,
        start: round3(hyp[j].start),
        end: round3(hyp[j].end)
      });
      i += 1;
      j += 1;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }

  if (words.length !== n) {
    return {
      ok: false,
      reason: 'timings-incomplete',
      detail: `${n - words.length} palabra(s) del guion sin tiempo en el audio`
    };
  }
  return { ok: true, words };
}

function round3(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

/**
 * Valida cobertura total y orden (RF-47): mismas palabras que el guion, en
 * orden, sin solapes, y dentro de la duración del WAV (+150 ms de N-10).
 */
export function coverage(words, expected, { duration_s } = {}) {
  if (!Array.isArray(words)) {
    return { ok: false, reason: 'timings-incomplete', detail: 'words.json no es una lista' };
  }
  if (words.length !== expected.length) {
    return {
      ok: false,
      reason: 'timings-incomplete',
      detail: `el guion tiene ${expected.length} palabras y words.json ${words.length}`
    };
  }

  let previousEnd = 0;
  for (let index = 0; index < words.length; index += 1) {
    const entry = words[index];
    if (!entry || typeof entry.word !== 'string') {
      return { ok: false, reason: 'timings-invalid', detail: `palabra ${index} sin texto` };
    }
    const start = Number(entry.start);
    const end = Number(entry.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) {
      return { ok: false, reason: 'timings-invalid', detail: `tiempos inválidos en "${entry.word}"` };
    }
    if (normalizeWord(entry.word) !== expected[index].norm) {
      return {
        ok: false,
        reason: 'timings-incomplete',
        detail: `se esperaba "${expected[index].word}" y llegó "${entry.word}"`
      };
    }
    if (start < previousEnd - 0.001) {
      return { ok: false, reason: 'timings-overlap', detail: `solape en "${entry.word}"` };
    }
    previousEnd = end;
  }

  if (Number.isFinite(duration_s) && words.length > 0) {
    const limit = duration_s + 0.15; // tolerancia de desfase de N-10
    if (Number(words[words.length - 1].end) > limit) {
      return {
        ok: false,
        reason: 'timings-out-of-range',
        detail: `fin ${words[words.length - 1].end}s > audio ${duration_s}s + 150ms`
      };
    }
  }

  return { ok: true };
}

/** Serializa `words.json` de forma canónica y determinista (3 decimales). */
export function serializeWords(words) {
  const canonical = words.map((entry) => ({
    word: entry.word,
    start: round3(entry.start),
    end: round3(entry.end)
  }));
  return `${JSON.stringify(canonical, null, 2)}\n`;
}

export function writeWords(pieceDir, words) {
  writeFileSync(join(pieceDir, 'words.json'), serializeWords(words));
}

/** Lee `words.json`; `null` si falta o está corrupto. */
export function readWords(pieceDir) {
  const file = join(pieceDir, 'words.json');
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Sidecar con los hashes que atan `words.json` a un audio y un guion. */
export function writeWordsMeta(pieceDir, meta) {
  const body = {
    audio_sha256: meta.audio_sha256,
    script_sha256: meta.script_sha256,
    duration_s: round3(meta.duration_s),
    model: meta.model
  };
  writeFileSync(join(pieceDir, 'words.meta.json'), `${JSON.stringify(body, null, 2)}\n`);
}

export function readWordsMeta(pieceDir) {
  const file = join(pieceDir, 'words.meta.json');
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}
