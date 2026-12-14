import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)); // <root>/src/core

/** Raíz del repo del estudio, derivada de la ubicación de este módulo. */
export const STUDIO_ROOT = resolve(here, '..', '..');

/**
 * Rutas canónicas del árbol. Toda escritura debe caer bajo STUDIO_ROOT o
 * bajo `backup_root` (RF-8); el resto de módulos no construye rutas a mano.
 */
export const PATHS = Object.freeze({
  root: STUDIO_ROOT,
  // Media y artefactos (dentro del árbol, fuera de git)
  clips: join(STUDIO_ROOT, 'clips'),
  audio: join(STUDIO_ROOT, 'audio'),
  audioCache: join(STUDIO_ROOT, 'audio', 'cache'),
  audioVoice: join(STUDIO_ROOT, 'audio', 'voice'),
  audioModels: join(STUDIO_ROOT, 'audio', 'models'),
  modelsKokoro: join(STUDIO_ROOT, 'audio', 'models', 'kokoro'),
  modelsWhisper: join(STUDIO_ROOT, 'audio', 'models', 'whisper'),
  out: join(STUDIO_ROOT, 'out'),
  assets: join(STUDIO_ROOT, 'assets'),
  assetsFonts: join(STUDIO_ROOT, 'assets', 'fonts'),
  // Datos versionados
  projects: join(STUDIO_ROOT, 'projects'),
  bank: join(STUDIO_ROOT, 'bank'),
  fixtures: join(STUDIO_ROOT, 'fixtures'),
  vendor: join(STUDIO_ROOT, 'vendor'),
  config: join(STUDIO_ROOT, 'config'),
  storageConfig: join(STUDIO_ROOT, 'config', 'storage.json'),
  voicesConfig: join(STUDIO_ROOT, 'config', 'voices.json'),
  budgetConfig: join(STUDIO_ROOT, 'config', 'budget.json'),
  // Entorno Python aislado
  venv: join(STUDIO_ROOT, '.venv'),
  venvPython: join(
    STUDIO_ROOT,
    '.venv',
    ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python'])
  ),
  requirements: join(STUDIO_ROOT, 'requirements.txt')
});

/** true si `child` está dentro de `parent` (ambos absolutos). */
export function isInside(parent, child) {
  const rel = relative(resolve(parent), resolve(child));
  return rel === '' || (!rel.startsWith('..') && !rel.startsWith(`..${sep}`));
}
