import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PATHS } from '../core/paths.mjs';
import { StudioError } from '../core/errors.mjs';
import { alignWords, scriptTokens } from './words.mjs';

const ALIGN_SCRIPT = join(PATHS.root, 'scripts', 'align_whisper.py');
const MARKER = 'ALIGN_JSON:';

/**
 * Alineación forzada local (RF-45, RF-49): faster-whisper `tiny` sobre el WAV,
 * con el texto exacto de los beats como `initial_prompt`. Sin red y sin
 * proveedor de timings. Devuelve las palabras del guion con sus tiempos.
 */
export function alignAudio({
  audioPath,
  text,
  model = 'tiny',
  language = 'es',
  python = PATHS.venvPython
}) {
  if (!existsSync(python)) {
    throw new StudioError('Alineador ausente: no existe el intérprete del venv.', {
      code: 'aligner-missing'
    });
  }
  if (!existsSync(ALIGN_SCRIPT)) {
    throw new StudioError(`Alineador ausente: falta ${ALIGN_SCRIPT}.`, { code: 'aligner-missing' });
  }

  const payload = JSON.stringify({
    audio: audioPath,
    text,
    model,
    language,
    models_dir: PATHS.modelsWhisper
  });
  const result = spawnSync(python, [ALIGN_SCRIPT], {
    input: payload,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, HF_HUB_OFFLINE: '1', PYTHONIOENCODING: 'utf-8' }
  });

  if (result.error) {
    throw new StudioError(`Alineador no ejecutable: ${result.error.message}`, {
      code: 'aligner-missing'
    });
  }

  const stdout = result.stdout ?? '';
  const line = stdout
    .split(/\r?\n/)
    .filter((entry) => entry.startsWith(MARKER))
    .pop();

  if (!line) {
    const detail = (result.stderr ?? '').split(/\r?\n/).filter(Boolean).pop() ?? 'sin salida';
    const missing = /faster_whisper|ModuleNotFoundError|No module named/i.test(result.stderr ?? '');
    throw new StudioError(
      `Alineación fallida (exit ${result.status}): ${detail}`,
      { code: missing ? 'aligner-missing' : 'align-error' }
    );
  }

  const data = JSON.parse(line.slice(MARKER.length));
  if (data.error) {
    throw new StudioError(`Alineador ausente: ${data.detail ?? data.error}`, {
      code: 'aligner-missing'
    });
  }

  const aligned = alignWords(scriptTokens(text), data.words);
  if (!aligned.ok) {
    throw new StudioError(`Timings incompletos: ${aligned.detail}`, { code: aligned.reason });
  }

  return { words: aligned.words, duration_s: data.duration_s };
}
