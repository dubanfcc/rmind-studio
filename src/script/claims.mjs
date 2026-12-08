import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseFrontmatter } from '../pieces/layout.mjs';

const BEAT_HEADING = /^##\s+Beat\s+(\d+)\s*(?:[·-]\s*([0-9]+(?:\.[0-9]+)?)\s*s)?\s*$/i;

function finalizeBeat(beat) {
  return {
    index: beat.index,
    duration: beat.duration,
    text: beat.lines.join('\n').trim()
  };
}

/** Extrae los beats `## Beat <n> · <seg>s` del cuerpo de `script.md` (RF-27). */
export function extractBeats(body = '') {
  const beats = [];
  let current = null;

  for (const line of String(body).split('\n')) {
    if (/^##\s+/.test(line)) {
      if (current) {
        beats.push(finalizeBeat(current));
        current = null;
      }
      const match = line.match(BEAT_HEADING);
      if (match) {
        current = {
          index: Number.parseInt(match[1], 10),
          duration: match[2] === undefined ? null : Number.parseFloat(match[2]),
          lines: []
        };
      }
      continue;
    }
    if (current) current.lines.push(line);
  }

  if (current) beats.push(finalizeBeat(current));
  return beats.sort((a, b) => a.index - b.index);
}

function normalizeClaims(value) {
  if (!Array.isArray(value)) return [];
  return value.map((claim) => {
    if (!claim || typeof claim !== 'object') return claim;
    const ids = claim.source_ids;
    return {
      text: claim.text,
      source_ids: Array.isArray(ids) ? ids : ids === undefined || ids === null ? null : [ids]
    };
  });
}

/** Lee `script.md`: claims declaradas y beats del cuerpo. */
export function readScript(pieceDir) {
  const file = join(pieceDir, 'script.md');
  if (!existsSync(file)) return { claims: [], body: '', beats: [], exists: false };
  const { data, body } = parseFrontmatter(readFileSync(file, 'utf8'));
  return { claims: normalizeClaims(data.claims), body, beats: extractBeats(body), exists: true };
}

/**
 * Valida `claims[]` contra los ids de `research.md` (RF-31). Una entrada
 * ausente, vacía o con un id inexistente produce `claim-unreferenced`.
 */
export function validateClaims(claims, sourceIds = new Set()) {
  if (!Array.isArray(claims)) {
    return { ok: false, reason: 'claim-unreferenced', message: 'claims no es una lista' };
  }

  for (let index = 0; index < claims.length; index += 1) {
    const claim = claims[index];
    if (!claim || typeof claim !== 'object') {
      return { ok: false, reason: 'claim-unreferenced', message: `claims[${index}] inválida` };
    }
    if (typeof claim.text !== 'string' || claim.text.trim() === '') {
      return { ok: false, reason: 'claim-unreferenced', message: `claims[${index}] sin text` };
    }
    const ids = claim.source_ids;
    if (!Array.isArray(ids) || ids.length === 0) {
      return {
        ok: false,
        reason: 'claim-unreferenced',
        message: `claims[${index}] sin source_ids`
      };
    }
    for (const id of ids) {
      if (!sourceIds.has(String(id))) {
        return {
          ok: false,
          reason: 'claim-unreferenced',
          message: `claims[${index}] referencia ${id} inexistente en research.md`
        };
      }
    }
  }

  return { ok: true };
}

/** Casilla 2 de N-9: solo un gancho escrito a mano habilita el gate (RF-26). */
export function checkHook(value) {
  if (value === 'manual') return { ok: true };
  return {
    ok: false,
    reason: 'hook-not-manual',
    message: value
      ? `hook_provenance="${value}" bloquea la casilla 2`
      : 'falta hook_provenance (casilla 2)'
  };
}
