import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

/** Objetivos de N-10. */
export const LOUDNESS_TARGETS = Object.freeze({
  voice_lufs: -16,
  mix_lufs: -14,
  tolerance_lu: 1,
  peak_dbtp: -1
});

function runFfmpeg(args) {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...args], {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = String(result.stderr ?? '')
      .trim()
      .split('\n')
      .slice(-3)
      .join(' | ');
    throw new Error(`ffmpeg falló (${result.status}): ${detail}`);
  }
  return `${result.stderr ?? ''}\n${result.stdout ?? ''}`;
}

/** Loudness integrado (LUFS) y pico real (dBTP) con `ebur128` (N-10). */
export function measureLoudness(file) {
  if (!existsSync(file)) throw new Error(`no existe el archivo: ${file}`);
  const output = runFfmpeg(['-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const integrated = output.match(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/);
  const peak = output.match(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dB(?:TP|FS)/);
  return {
    integrated_lufs: integrated ? Number(integrated[1]) : null,
    true_peak_dbtp: peak ? Number(peak[1]) : null
  };
}

/**
 * Normaliza la voz a −16 LUFS / pico ≤ −1 dBTP (N-10) en un WAV PCM.
 * `loudnorm` de una pasada es estable en este shell; la duración se conserva
 * lo suficiente para que los cues de `words.json` sigan dentro de ±150 ms.
 */
export function normalizeVoice(input, output, { targetLufs = LOUDNESS_TARGETS.voice_lufs, truePeak = LOUDNESS_TARGETS.peak_dbtp } = {}) {
  if (!existsSync(input)) throw new Error(`no existe la voz: ${input}`);
  runFfmpeg([
    '-y',
    '-i',
    input,
    '-af',
    `loudnorm=I=${targetLufs}:TP=${truePeak}:LRA=11`,
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    output
  ]);
  return measureLoudness(output);
}

/**
 * Mezcla final: gana la voz hasta −14 LUFS (la mezcla es la voz sin música en
 * esta versión) con un limitador de pico real a −1 dBTP. Devuelve la ganancia
 * aplicada y la medición real del WAV mezclado.
 */
export function mixVoice(input, output, { targetLufs = LOUDNESS_TARGETS.mix_lufs, truePeak = LOUDNESS_TARGETS.peak_dbtp } = {}) {
  const voice = measureLoudness(input);
  const base = Number.isFinite(voice.integrated_lufs) ? voice.integrated_lufs : targetLufs - 2;
  const gainDb = Math.round((targetLufs - base) * 10) / 10;
  const limit = Math.round(10 ** (truePeak / 20) * 1000) / 1000;
  runFfmpeg([
    '-y',
    '-i',
    input,
    '-af',
    `volume=${gainDb}dB,alimiter=limit=${limit}:level=false`,
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    output
  ]);
  return { gain_db: gainDb, ...measureLoudness(output) };
}

/** Rellena con silencio hasta `seconds` para que el audio cubra el render. */
export function padAudio(input, output, seconds) {
  runFfmpeg([
    '-y',
    '-i',
    input,
    '-af',
    `apad=whole_dur=${seconds}`,
    '-t',
    String(seconds),
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    output
  ]);
  return output;
}
