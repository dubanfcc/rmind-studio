import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PATHS } from '../core/paths.mjs';
import { StudioError } from '../core/errors.mjs';

/** Configuración de motores (`config/engines.json`): entry + args de versión. */
export function loadEngineConfig() {
  return JSON.parse(readFileSync(join(PATHS.config, 'engines.json'), 'utf8'));
}

const VENV_PYTHON_FORMS = new Set([
  '{venvPython}',
  '.venv/Scripts/python.exe',
  '.venv/bin/python',
  '.venv\\Scripts\\python.exe',
  '.venv\\bin\\python'
]);

function commandOf(entry) {
  const [command, ...args] = entry;
  let resolved;
  if (VENV_PYTHON_FORMS.has(command)) {
    resolved = PATHS.venvPython;
  } else {
    resolved = command === 'node' ? command : join(PATHS.root, command);
  }
  return { command: resolved, args };
}

/**
 * Sonda un motor ejecutando su entrypoint con `--version` (RF-52). Un motor no
 * operativo se reporta como bloqueo con su nombre; nunca se cambia en silencio.
 */
export function probeEngine(engine, { config = loadEngineConfig() } = {}) {
  const entry = config?.[engine]?.entry;
  if (!Array.isArray(entry) || entry.length === 0) {
    return {
      ok: false,
      engine,
      reason: 'engine-not-operational',
      version: null,
      detail: 'motor sin entrypoint configurado'
    };
  }

  const { command, args } = commandOf(entry);
  const versionArgs = config[engine].version_args ?? ['--version'];
  const result = spawnSync(command, [...args, ...versionArgs], {
    cwd: PATHS.root,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 60_000
  });
  const version = String(result.stdout ?? '').trim();

  if (result.error || result.status !== 0 || version === '') {
    const detail =
      result.error?.message ??
      String(result.stderr ?? '')
        .trim()
        .split('\n')[0] ??
      `exit ${result.status}`;
    return { ok: false, engine, reason: 'engine-not-operational', version: null, detail };
  }

  return { ok: true, engine, reason: null, version, detail: null };
}

/** Bloquea si el motor elegido no responde `--version`; nombra el motor (RF-52). */
export function requireOperational(engine, options = {}) {
  const probe = probeEngine(engine, options);
  if (!probe.ok) {
    throw new StudioError(
      `Motor "${engine}" no operativo: ${probe.detail}. No se cambia de motor sin decisión humana.`,
      { code: 'engine-not-operational' }
    );
  }
  return probe;
}

/**
 * Invoca el motor con el contrato común `--input/--output`. El adaptador del
 * estudio entrega un JSON de escena; el motor devuelve el MP4 y nada más.
 */
export function runEngine(engine, { input, output, config = loadEngineConfig() } = {}) {
  const entry = config?.[engine]?.entry;
  if (!Array.isArray(entry) || entry.length === 0) {
    throw new StudioError(`Motor "${engine}" sin entrypoint.`, { code: 'engine-not-operational' });
  }
  if (!existsSync(input)) {
    throw new StudioError(`Entrada del motor ausente: ${input}`, { code: 'engine-input-missing' });
  }

  const { command, args } = commandOf(entry);
  const result = spawnSync(command, [...args, '--input', input, '--output', output], {
    cwd: PATHS.root,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024
  });

  if (result.error || result.status !== 0 || !existsSync(output)) {
    const detail =
      result.error?.message ??
      String(result.stderr ?? '')
        .trim()
        .split('\n')
        .slice(-3)
        .join(' | ') ??
      `exit ${result.status}`;
    throw new StudioError(`Render fallido en el motor "${engine}": ${detail}`, {
      code: 'engine-render-failed'
    });
  }

  return { engine, output, stdout: String(result.stdout ?? '').trim() };
}
