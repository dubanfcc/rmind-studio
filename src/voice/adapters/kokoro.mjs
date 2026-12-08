import { existsSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { PATHS } from '../../core/paths.mjs';

const SYNTH_SCRIPT = join(PATHS.root, 'scripts', 'kokoro_synth.py');
const MARKER = 'KOKORO_JSON:';

function findOnnx(dir = PATHS.modelsKokoro) {
  const onnxDir = join(dir, 'onnx');
  if (!existsSync(onnxDir)) return null;
  const file = readdirSync(onnxDir).find((name) => /^model.*\.onnx$/.test(name));
  return file ? join(onnxDir, file) : null;
}

/** Ejecuta la síntesis Kokoro real por Python. Lanza con `reason` si falla. */
function synthViaPython({ text, voiceId, outPath, speed, lang }) {
  const model = findOnnx();
  if (!model) {
    const error = new Error(`modelo Kokoro ausente en ${PATHS.modelsKokoro}`);
    error.reason = 'provider-error';
    throw error;
  }
  const payload = JSON.stringify({
    model,
    voices_dir: join(PATHS.modelsKokoro, 'voices'),
    npz: join(PATHS.modelsKokoro, 'voices.npz'),
    out: outPath,
    text,
    voice: voiceId,
    speed: speed ?? 1.0,
    lang: lang ?? 'es'
  });

  const result = spawnSync(PATHS.venvPython, [SYNTH_SCRIPT], {
    input: payload,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 300_000,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
  });

  if (result.error) {
    const error = new Error(`Kokoro no ejecutable: ${result.error.message}`);
    error.reason = 'provider-error';
    throw error;
  }
  const line = String(result.stdout ?? '')
    .split(/\r?\n/)
    .find((row) => row.startsWith(MARKER));
  if (result.status !== 0 || !line) {
    const error = new Error(`Kokoro falló (exit ${result.status}): ${(result.stderr ?? '').split('\n')[0]}`);
    error.reason = 'provider-error';
    throw error;
  }
  const metrics = JSON.parse(line.slice(MARKER.length));
  if (!(metrics.duration_s > 0) || !(metrics.rms > 0)) {
    const error = new Error(`Kokoro produjo audio silencioso (dur=${metrics.duration_s}s rms=${metrics.rms})`);
    error.reason = 'provider-error';
    throw error;
  }
  return metrics;
}

/**
 * Eslabón local Kokoro (N-3): 0 red, 0 costo, `commercial_use = yes`. El audio se
 * escribe en `outPath`; las métricas permiten validar que no es silencio.
 */
export function createKokoroAdapter(config = {}, { synthesize = synthViaPython } = {}) {
  return {
    id: 'kokoro-local',
    model: config.model ?? 'kokoro-82m',
    license_class: config.license_class ?? 'free-any',
    commercial_use: config.commercial_use ?? 'yes',
    max_chars_per_request: config.max_chars_per_request ?? null,
    cost: 0,
    canReproduce: () => true,
    synthesize({ text, voiceId, outPath }) {
      try {
        return synthesize({ text, voiceId, outPath });
      } finally {
        // Nada que limpiar: outPath es el destino final o temporal gestionado por la cadena.
      }
    }
  };
}

export { synthViaPython, findOnnx, MARKER as KOKORO_MARKER };
