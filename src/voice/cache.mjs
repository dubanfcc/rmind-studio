import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PATHS } from '../core/paths.mjs';

/**
 * Caché de audio por eslabón (N-6). Cada entrada vive en su propio proveedor:
 * `audio/cache/<provider>/<sha256>.wav` + sidecar `<sha256>.json`. El sidecar
 * conserva `license_class`, `commercial_use` y `provider_origin`, de modo que un
 * acierto hereda la licencia del eslabón que la generó (nunca se "blanquea").
 */
export function cacheDir(provider, base = PATHS.audioCache) {
  return join(base, provider);
}

/** Ruta relativa (para logs) de un archivo bajo la raíz del estudio. */
export function relToRoot(absolutePath) {
  return relative(PATHS.root, absolutePath).split('\\').join('/');
}

/** Devuelve la entrada o `null` si no existe audio + sidecar válidos. */
export function cacheLookup(provider, key, base = PATHS.audioCache) {
  const dir = cacheDir(provider, base);
  const audioPath = join(dir, `${key}.wav`);
  const sidecarPath = join(dir, `${key}.json`);
  if (!existsSync(audioPath) || !existsSync(sidecarPath)) return null;
  try {
    const meta = JSON.parse(readFileSync(sidecarPath, 'utf8'));
    return { audioPath, sidecarPath, meta };
  } catch {
    return null;
  }
}

/** Almacena el audio (copia de bytes) y su sidecar con los metadatos de licencia. */
export function cacheStore(provider, key, audioBytes, meta, base = PATHS.audioCache) {
  const dir = cacheDir(provider, base);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${key}.wav`), audioBytes);
  writeFileSync(join(dir, `${key}.json`), `${JSON.stringify(meta, null, 2)}\n`);
  return dir;
}
