import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, extname, join, relative } from 'node:path';
import { PATHS } from '../core/paths.mjs';
import { creditRequired, validateKind, validateLicense } from './license.mjs';
import { normalizeProvenance, validateProvenance } from './provenance.mjs';
import { findById, findBySha, INDEX_FILE, readIndex, writeIndex } from './index.mjs';

/** Tipos con metraje propio; el resto no necesita `duration`. */
const TIMED_KINDS = new Set(['motion', 'audio']);

function posix(path) {
  return path.split('\\').join('/');
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function sha256Bytes(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

/** Duración en segundos vía ffprobe; `null` si no es un media legible. */
export function probeDuration(filePath) {
  const result = spawnSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', filePath],
    { encoding: 'utf8', windowsHide: true }
  );
  if (result.status !== 0) return null;
  const value = Number.parseFloat((result.stdout ?? '').trim());
  return Number.isFinite(value) ? Math.round(value * 1000) / 1000 : null;
}

function normalizeTags(tags) {
  const list = Array.isArray(tags)
    ? tags
    : String(tags ?? '')
        .split(',');
  return [...new Set(list.map((tag) => text(tag)).filter((tag) => tag !== ''))];
}

function fail(reason, message) {
  const error = new Error(message);
  error.code = reason;
  return error;
}

function mediaPlan(kind, id, filePath, { clipsDir, assetsDir }) {
  if (kind === 'refs') return null;
  const extension = extname(filePath);
  if (kind === 'fonts') {
    return { dir: join(assetsDir, 'fonts'), file: join(assetsDir, 'fonts', `${id}${extension}`) };
  }
  return { dir: clipsDir, file: join(clipsDir, `${id}${extension}`) };
}

/**
 * Alta de un recurso del banco (RF-58…RF-63, RF-70). Valida licencia,
 * `provenance`, crédito, fuente/url y tipo; detecta duplicado por hash de
 * contenido; copia la media fuera de git y registra el recurso en el índice.
 * Lanza un error con `code` = motivo exacto del rechazo.
 */
export function ingestClip({
  filePath,
  kind,
  license,
  credit,
  provenance,
  tags,
  piece,
  licenseFile,
  url,
  duration,
  indexPath = INDEX_FILE,
  clipsDir = PATHS.clips,
  assetsDir = PATHS.assets,
  rootDir = PATHS.root
}) {
  const kindCheck = validateKind(kind);
  if (!kindCheck.ok) throw fail(kindCheck.reason, `Categoría inválida: ${kind}`);
  const licenseCheck = validateLicense(license);
  if (!licenseCheck.ok) throw fail(licenseCheck.reason, `Licencia inválida: ${license}`);

  const provCheck = validateProvenance({ license, provenance });
  if (!provCheck.ok) throw fail(provCheck.reason, `Provenance rechazada: ${provCheck.reason}`);

  if (creditRequired(license) && text(credit) === '') {
    throw fail('credit-missing', `La licencia ${license} exige --credit.`);
  }
  if (kind === 'refs') {
    if (text(url) === '') throw fail('ref-url-missing', 'Una referencia exige --url.');
    if (text(credit) === '') throw fail('credit-missing', 'Una referencia exige --credit del autor.');
  }
  if (kind === 'fonts' || license === 'licensed-library') {
    if (text(licenseFile) === '') {
      throw fail('license-file-missing', `Falta el archivo de licencia para ${kind}/${license}.`);
    }
    if (!existsSync(licenseFile)) {
      throw fail('license-file-missing', `No existe el archivo de licencia: ${licenseFile}`);
    }
  }
  if (kind !== 'refs') {
    if (text(filePath) === '' || !existsSync(filePath)) {
      throw fail('file-missing', `No existe el recurso: ${filePath}`);
    }
  }

  const index = readIndex(indexPath);

  if (kind === 'refs') {
    const sha = sha256Bytes(Buffer.from(url, 'utf8'));
    if (findBySha(index, sha)) throw fail('duplicate-content', 'La referencia ya está en el banco.');
    const id = `refs-${sha.slice(0, 12)}`;
    if (findById(index, id)) throw fail('duplicate-content', 'La referencia ya está en el banco.');
    const entry = entryFor({
      id,
      kind,
      license,
      credit,
      provenance: provCheck.provenance,
      duration: null,
      tags,
      piece,
      files: [],
      sha,
      url: text(url)
    });
    index.clips.push(entry);
    writeIndex(index, indexPath);
    return entry;
  }

  const buffer = readFileSync(filePath);
  const sha = sha256Bytes(buffer);
  if (findBySha(index, sha)) {
    throw fail('duplicate-content', 'Ese contenido ya existe en el banco (mismo sha256).');
  }

  let resolvedDuration = duration ?? null;
  if (resolvedDuration === null && TIMED_KINDS.has(kind)) {
    resolvedDuration = probeDuration(filePath);
    if (resolvedDuration === null) {
      throw fail('duration-unavailable', `ffprobe no pudo leer la duración de ${basename(filePath)}.`);
    }
  }

  const id = `${kind}-${sha.slice(0, 12)}`;
  if (findById(index, id)) throw fail('duplicate-content', 'Ese contenido ya existe en el banco.');

  const plan = mediaPlan(kind, id, filePath, { clipsDir, assetsDir });
  mkdirSync(plan.dir, { recursive: true });
  copyFileSync(filePath, plan.file);

  const files = [posix(relative(rootDir, plan.file))];
  let licenseFileRef = null;
  if (text(licenseFile) !== '') {
    const ext = extname(licenseFile) || '.txt';
    const licenseDir = join(plan.dir, 'licenses');
    mkdirSync(licenseDir, { recursive: true });
    const licenseDest = join(licenseDir, `${id}.license${ext}`);
    copyFileSync(licenseFile, licenseDest);
    licenseFileRef = posix(relative(rootDir, licenseDest));
  }

  const entry = entryFor({
    id,
    kind,
    license,
    credit,
    provenance: provCheck.provenance,
    duration: resolvedDuration,
    tags,
    piece,
    files,
    sha,
    licenseFile: licenseFileRef
  });
  index.clips.push(entry);
  writeIndex(index, indexPath);
  return entry;
}

function entryFor({
  id,
  kind,
  license,
  credit,
  provenance,
  duration,
  tags,
  piece,
  files,
  sha,
  url,
  licenseFile
}) {
  const entry = {
    id,
    kind,
    license,
    credit: text(credit) || null,
    provenance: normalizeProvenance(provenance),
    duration: duration === null ? null : Math.round(Number(duration) * 1000) / 1000,
    tags: normalizeTags(tags),
    times_used_channel: 0,
    first_used_at: null,
    added_by_piece: text(piece) || null,
    files,
    sha256: sha
  };
  if (licenseFile) entry.license_file = licenseFile;
  if (kind === 'refs') entry.url = url;
  return entry;
}

/** Tamaño físico de un archivo del banco (diagnóstico de `--verify`). */
export function mediaSize(path) {
  return existsSync(path) ? statSync(path).size : 0;
}
