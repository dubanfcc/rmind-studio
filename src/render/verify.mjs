import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';

/** Tolerancia de duración del render contra `target_duration` (RF-54, RNF-21). */
export const RENDER_TOLERANCE_S = 0.15;
/** Tolerancia del desfase de subtítulos contra `words.json` (N-10). */
export const SUBTITLE_TOLERANCE_MS = 150;
/** Loudness de voz y mezcla (N-10). */
export const LOUDNESS = Object.freeze({ voice_lufs: -16, mix_lufs: -14, tolerance_lu: 1, peak_dbtp: -1 });

function round(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(Number(value) * factor) / factor;
}

/**
 * Desfase máximo cue a cue entre los subtítulos quemados por un motor y
 * `words.json` (N-10, RF-54). Sin cues (o cues distintas) no se puede probar
 * sincronía: devuelve `Infinity`, que falla la verificación.
 */
export function cueOffsetMs(cues, words) {
  if (!Array.isArray(cues) || !Array.isArray(words) || words.length === 0) return Infinity;
  if (cues.length !== words.length) return Infinity;

  let worst = 0;
  for (let index = 0; index < words.length; index += 1) {
    const cue = cues[index];
    const word = words[index];
    if (!cue || String(cue.word) !== String(word.word)) return Infinity;
    const start = Math.abs(Number(cue.start) - Number(word.start));
    const end = Math.abs(Number(cue.end) - Number(word.end));
    if (!Number.isFinite(start) || !Number.isFinite(end)) return Infinity;
    worst = Math.max(worst, start, end);
  }
  return round(worst * 1000, 1);
}

/**
 * Verifica un render contra RF-54: 1080×1920, H.264/AAC, duración ±150 ms,
 * loudness/pico de N-10, frame no negro, audio no silencioso y desfase de
 * subtítulos ≤ 150 ms. Un fallo invalida el render como aprobado (RF-55).
 */
export function verifyRenderMeta(meta, { targetDuration } = {}) {
  const fail = (reason, detail) => ({ ok: false, reason, detail });

  if (!meta || typeof meta !== 'object') return fail('render-meta', 'sin metadatos de render');

  if (meta.width !== 1080 || meta.height !== 1920) {
    return fail('render-resolution', `${meta.width}x${meta.height} ≠ 1080x1920`);
  }
  if (meta.video_codec !== 'h264') {
    return fail('render-video-codec', `vídeo ${meta.video_codec}`);
  }
  if (meta.has_audio !== true || meta.audio_codec !== 'aac') {
    return fail('render-audio', `sin audio AAC (audio=${meta.has_audio}, códec=${meta.audio_codec})`);
  }

  const target = Number(targetDuration);
  if (!Number.isFinite(target) || target <= 0) {
    return fail('render-target-duration', `target_duration inválido: ${targetDuration}`);
  }
  const duration = Number(meta.duration_s);
  if (!Number.isFinite(duration) || Math.abs(duration - target) > RENDER_TOLERANCE_S + 1e-9) {
    return fail(
      'render-duration',
      `duración ${duration}s fuera de ${target}s ± ${RENDER_TOLERANCE_S}s`
    );
  }

  const loudness = meta.loudness ?? {};
  const voice = Number(loudness.voice_lufs);
  const mix = Number(loudness.mix_lufs);
  if (
    !Number.isFinite(voice) ||
    Math.abs(voice - LOUDNESS.voice_lufs) > LOUDNESS.tolerance_lu + 1e-9
  ) {
    return fail('render-loudness', `voz ${voice} LUFS ≠ ${LOUDNESS.voice_lufs} ± ${LOUDNESS.tolerance_lu}`);
  }
  if (
    !Number.isFinite(mix) ||
    Math.abs(mix - LOUDNESS.mix_lufs) > LOUDNESS.tolerance_lu + 1e-9
  ) {
    return fail('render-loudness', `mezcla ${mix} LUFS ≠ ${LOUDNESS.mix_lufs} ± ${LOUDNESS.tolerance_lu}`);
  }

  const voicePeak = Number(loudness.voice_peak_dbtp);
  const mixPeak = Number(loudness.mix_peak_dbtp);
  if (!Number.isFinite(voicePeak) || voicePeak > LOUDNESS.peak_dbtp + 1e-9) {
    return fail('render-peak', `pico de voz ${voicePeak} dBTP > ${LOUDNESS.peak_dbtp} dBTP`);
  }
  if (!Number.isFinite(mixPeak) || mixPeak > LOUDNESS.peak_dbtp + 1e-9) {
    return fail('render-peak', `pico de mezcla ${mixPeak} dBTP > ${LOUDNESS.peak_dbtp} dBTP`);
  }

  if (meta.non_black !== true) return fail('render-black', 'frame representativo en negro');
  if (meta.non_silent !== true) return fail('render-silent', 'audio silencioso');

  const offset = Number(meta.subtitle_offset_ms);
  if (!Number.isFinite(offset) || offset > SUBTITLE_TOLERANCE_MS) {
    return fail('render-subtitle-offset', `desfase ${offset} ms > ${SUBTITLE_TOLERANCE_MS} ms`);
  }

  return { ok: true, reason: null, detail: null };
}

/**
 * Identidad registrada por un render vigente: se lee de `render.json`, nunca del
 * snapshot actual, para que un cambio de configuración no reescriba renders ya
 * verificados (RF-13, RNF-19).
 */
export function readRenderIdentity(file) {
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    return parsed?.identity ?? null;
  } catch {
    return null;
  }
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
    ...options
  });
  if (result.error) throw result.error;
  return result;
}

/** `ffprobe` de un MP4: resolución, códecs, audio y duración real. */
export function probeMp4(file) {
  if (!existsSync(file)) throw new Error(`no existe el MP4: ${file}`);
  const result = run('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type,codec_name,width,height',
    '-show_entries',
    'format=duration',
    '-of',
    'json',
    file
  ]);
  if (result.status !== 0) {
    throw new Error(`ffprobe falló (${result.status}): ${(result.stderr ?? '').trim()}`);
  }
  const parsed = JSON.parse(result.stdout);
  const streams = parsed.streams ?? [];
  const video = streams.find((stream) => stream.codec_type === 'video') ?? {};
  const audio = streams.find((stream) => stream.codec_type === 'audio') ?? null;
  return {
    width: Number(video.width),
    height: Number(video.height),
    video_codec: video.codec_name ?? null,
    audio_codec: audio?.codec_name ?? null,
    has_audio: audio !== null,
    duration_s: Number(parsed.format?.duration),
    bytes: statSync(file).size
  };
}

/**
 * Loudness integrado y pico real de un archivo de audio/MP4 con `ebur128`
 * (N-10). Reexportado desde `audio/loudness.mjs` (fuente única de la medición).
 */
export { measureLoudness } from '../audio/loudness.mjs';

/** Frame representativo no negro (RF-54): brillo medio/máximo del plano medio. */
export function probeFrameBrightness(file) {
  const duration = probeMp4(file).duration_s;
  const at = Math.max(0, Math.min(duration / 2, duration - 0.1));
  const result = run('ffmpeg', [
    '-hide_banner',
    '-v',
    'info',
    '-ss',
    String(at),
    '-i',
    file,
    '-frames:v',
    '1',
    '-vf',
    'signalstats,metadata=print',
    '-f',
    'null',
    '-'
  ]);
  const output = `${result.stderr ?? ''}\n${result.stdout ?? ''}`;
  const average = output.match(/lavfi\.signalstats\.YAVG=(-?\d+(?:\.\d+)?)/);
  const maximum = output.match(/lavfi\.signalstats\.YMAX=(-?\d+(?:\.\d+)?)/);
  return {
    y_avg: average ? Number(average[1]) : null,
    y_max: maximum ? Number(maximum[1]) : null
  };
}

/** Sonoridad real del MP4: `false` si todo el audio está bajo -50 dB. */
export function probeAudioLevel(file) {
  const result = run('ffmpeg', [
    '-hide_banner',
    '-nostats',
    '-i',
    file,
    '-vn',
    '-af',
    'volumedetect',
    '-f',
    'null',
    '-'
  ]);
  const output = `${result.stderr ?? ''}\n${result.stdout ?? ''}`;
  const max = output.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
  return { max_volume_db: max ? Number(max[1]) : null };
}

/** Comprueba las tres señales de RF-54 que necesitan media real. */
export function probeRenderMedia(file) {
  const probe = probeMp4(file);
  const brightness = probeFrameBrightness(file);
  const level = probeAudioLevel(file);
  return {
    ...probe,
    y_avg: brightness.y_avg,
    y_max: brightness.y_max,
    max_volume_db: level.max_volume_db,
    non_black: brightness.y_max !== null && brightness.y_max >= 30,
    non_silent: level.max_volume_db !== null && level.max_volume_db > -50
  };
}
