import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PATHS } from '../core/paths.mjs';
import { creditRequired, validateLicense } from './license.mjs';
import { normalizeProvenance, validateProvenance } from './provenance.mjs';

/** Índice versionado del banco (la media vive fuera de git). */
export const INDEX_FILE = join(PATHS.bank, 'index.json');

export function emptyIndex() {
  return { version: 1, clips: [] };
}

/** Lee `bank/index.json`; si no existe devuelve un índice vacío. */
export function readIndex(file = INDEX_FILE) {
  if (!existsSync(file)) return emptyIndex();
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  if (!parsed || !Array.isArray(parsed.clips)) return emptyIndex();
  return { version: parsed.version ?? 1, clips: parsed.clips };
}

/** Serialización canónica: mismo orden de inserción, LF final. */
export function serializeIndex(index) {
  return `${JSON.stringify({ version: index.version ?? 1, clips: index.clips }, null, 2)}\n`;
}

export function writeIndex(index, file = INDEX_FILE) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, serializeIndex(index));
}

export function findById(index, id) {
  return index.clips.find((clip) => clip.id === id) ?? null;
}

export function findBySha(index, sha256) {
  return index.clips.find((clip) => clip.sha256 === sha256) ?? null;
}

/**
 * Valida el índice completo (RF-58…RF-63, RF-70). Devuelve todos los fallos
 * para que `--verify` los nombre; `ok` exige cero errores.
 */
export function verifyIndex(index) {
  const errors = [];
  const ids = new Set();
  const shas = new Set();

  for (const clip of index.clips) {
    const id = clip?.id ?? '(sin id)';
    if (!clip || typeof clip.id !== 'string' || clip.id.trim() === '') {
      errors.push({ id, reason: 'id-missing' });
      continue;
    }
    if (ids.has(clip.id)) errors.push({ id, reason: 'id-duplicate' });
    ids.add(clip.id);

    const license = validateLicense(clip.license);
    if (!license.ok) {
      errors.push({ id, reason: license.reason });
    } else if (creditRequired(clip.license) && text(clip.credit) === '') {
      errors.push({ id, reason: 'credit-missing' });
    }

    const provenance = normalizeProvenance(clip.provenance);
    const prov = validateProvenance({ license: clip.license, provenance });
    if (!prov.ok) errors.push({ id, reason: prov.reason });

    if (clip.kind === 'fonts' && text(clip.license_file) === '') {
      errors.push({ id, reason: 'license-file-missing' });
    }
    if (clip.kind === 'refs') {
      if (text(clip.url) === '') errors.push({ id, reason: 'ref-url-missing' });
      if (text(clip.credit) === '') errors.push({ id, reason: 'credit-missing' });
    }

    if (typeof clip.sha256 === 'string' && clip.sha256 !== '') {
      if (shas.has(clip.sha256)) errors.push({ id, reason: 'duplicate-content' });
      shas.add(clip.sha256);
    }
  }

  return { ok: errors.length === 0, errors };
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}
