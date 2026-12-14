import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from '../core/args.mjs';
import { StudioError, UsageError } from '../core/errors.mjs';
import { PATHS } from '../core/paths.mjs';
import { readBrief } from '../pieces/layout.mjs';
import { importResearch, readResearch } from '../research/sources.mjs';
import { checkHook, readScript, validateClaims } from '../script/claims.mjs';
import { readBeats, writeBeats } from '../script/beats.mjs';
import { writeApproval } from '../script/approval.mjs';
import { loadVoicesConfig, logResolution, resolveVoice } from '../voice/chain.mjs';
import { monthCost } from '../budget/ledger.mjs';
import { wavMetrics } from '../voice/wav.mjs';
import { alignAudio } from '../audio/align.mjs';
import {
  audioHash,
  coverage,
  readWords,
  readWordsMeta,
  scriptHash,
  scriptTokens,
  writeWords,
  writeWordsMeta
} from '../audio/words.mjs';
import { ingestClip } from '../bank/ingest.mjs';
import { readIndex, verifyIndex } from '../bank/index.mjs';
import { buildScene, resolveInputs } from '../render/inputs.mjs';
import { probeEngine, requireOperational, loadEngineConfig } from '../render/engines.mjs';
import { renderBoard } from '../render/board.mjs';
import { renderFilm } from '../render/film.mjs';
import {
  LOUDNESS,
  RENDER_TOLERANCE_S,
  SUBTITLE_TOLERANCE_MS,
  cueOffsetMs,
  probeRenderMedia,
  verifyRenderMeta
} from '../render/verify.mjs';
import { measureLoudness, mixVoice, normalizeVoice, padAudio } from '../audio/loudness.mjs';
import { renderIdentity } from '../identity/apply.mjs';

/** Etapas del contrato (plan §3). Se implementan por tarea. */
export const STAGE_NAMES = Object.freeze([
  'research',
  'script',
  'beats',
  'approve',
  'voice',
  'timings',
  'bank',
  'render',
  'gate',
  'publish'
]);

function pieceDirOf(piece) {
  const pieceDir = join(PATHS.projects, piece);
  if (!existsSync(pieceDir)) {
    throw new StudioError(`Pieza no encontrada: ${piece}.`, { code: 'piece-missing' });
  }
  return pieceDir;
}

function blocked(reason, message) {
  return new StudioError(message, { code: reason });
}

async function handleResearch({ piece, flags }) {
  const pieceDir = pieceDirOf(piece);

  const sourceFile = flags['source-file'];
  if (sourceFile === true) {
    throw new UsageError('--source-file requiere una ruta.');
  }
  const filePath =
    typeof sourceFile === 'string' ? resolve(process.cwd(), sourceFile) : undefined;
  if (filePath && !existsSync(filePath)) {
    throw new UsageError(`No existe el archivo de fuentes: ${sourceFile}`);
  }

  const result = await importResearch({
    pieceDir,
    filePath,
    offline: Boolean(flags.offline),
    checkLinks: Boolean(flags['check-links'])
  });

  const lines = [`Investigación — ${piece}`];
  for (const source of result.sources) {
    lines.push(`  ${source.id.padEnd(8)} ${source.link_status.padEnd(12)} ${source.url}`);
  }
  lines.push(
    `Gate: ok=${result.okCount}/${result.required} pendiente=${result.pending} ` +
      `rota=${result.broken} inalcanzable=${result.unreachable}`
  );
  process.stdout.write(`${lines.join('\n')}\n`);

  if (!result.ok) {
    throw blocked(
      result.reason,
      `Investigación bloqueada: ${result.reason} (ok=${result.okCount}, pendiente=${result.pending}, ` +
        `rota=${result.broken}, inalcanzable=${result.unreachable}; se exigen ${result.required} ok).`
    );
  }
  return 0;
}

function handleScript({ piece }) {
  const pieceDir = pieceDirOf(piece);
  const brief = readBrief(pieceDir) ?? {};
  const script = readScript(pieceDir);
  if (!script.exists) {
    throw new StudioError('Falta script.md en la pieza.', { code: 'script-missing' });
  }

  const sourceIds = new Set(readResearch(pieceDir).sources.map((source) => source.id));
  const claims = validateClaims(script.claims, sourceIds);
  if (!claims.ok) {
    throw blocked(claims.reason, `Guion bloqueado: ${claims.reason} — ${claims.message}`);
  }

  const hook = checkHook(brief.hook_provenance);
  if (!hook.ok) {
    throw blocked(hook.reason, `Gancho bloqueado: ${hook.reason} — ${hook.message}`);
  }

  process.stdout.write(
    `Guion — ${piece}: ${script.claims.length} claims referenciadas, ${script.beats.length} beats.\n`
  );
  return 0;
}

function handleBeats({ piece }) {
  const pieceDir = pieceDirOf(piece);
  const brief = readBrief(pieceDir) ?? {};
  const script = readScript(pieceDir);
  if (!script.exists) {
    throw new StudioError('Falta script.md en la pieza.', { code: 'script-missing' });
  }
  if (script.beats.length === 0) {
    throw blocked(
      'beats-empty',
      'No hay beats que derivar: script.md no contiene encabezados `## Beat <n> · <seg>s`.'
    );
  }

  const beats = writeBeats(pieceDir, { topic: brief.topic ?? piece, beats: script.beats });
  process.stdout.write(
    `Beats — ${piece}: ${beats.length} beats (${beats
      .map((beat) => `#${beat.index} ${beat.duration ?? '?'}s`)
      .join(', ')}).\n`
  );
  return 0;
}

function handleApprove({ piece, flags }) {
  if (flags.by === undefined || flags.by === true || String(flags.by).trim() === '') {
    throw new UsageError('Falta --by <nombre> para aprobar los beats.');
  }

  const pieceDir = pieceDirOf(piece);
  const approval = writeApproval(pieceDir, { by: String(flags.by).trim() });
  process.stdout.write(
    `Aprobación — ${piece}: beats_sha256=${approval.beats_sha256} ` +
      `by=${approval.approved_by} at=${approval.approved_at}.\n`
  );
  return 0;
}

const VOICE_MODES = new Set(['test', 'production']);

function requiredFlag(flags, key, message) {
  const value = flags[key];
  if (value === undefined || value === true || String(value).trim() === '') {
    throw new UsageError(message);
  }
  return String(value).trim();
}

/** Reescribe `voice_mode` en el frontmatter de `brief.md` (RF-16, RF-35). */
function setVoiceMode(pieceDir, mode) {
  const file = join(pieceDir, 'brief.md');
  const text = readFileSync(file, 'utf8');
  if (!/^voice_mode:/m.test(text)) {
    throw new StudioError('brief.md no declara voice_mode.', { code: 'brief-invalid' });
  }
  writeFileSync(file, text.replace(/^voice_mode:.*$/m, `voice_mode: "${mode}"`));
}

/**
 * Etapa `voice` (RF-33…RF-44, RF-83, RF-84). Resuelve la cadena del modo,
 * registra cada salto y la síntesis en `voice/voice.log`, y escribe
 * `voice/audio.wav`. El cambio de modo es explícito (`--by`) e invalida la voz
 * previa: la voz de `test` no se asciende a `production` (RF-35).
 */
async function handleVoice({ piece, flags }) {
  const mode = requiredFlag(flags, 'voice-mode', 'Falta --voice-mode test|production.');
  if (!VOICE_MODES.has(mode)) {
    throw new UsageError(`--voice-mode inválido: ${mode}. Usa test o production.`);
  }

  const pieceDir = pieceDirOf(piece);
  const brief = readBrief(pieceDir) ?? {};
  const currentMode = brief.voice_mode ?? 'test';

  if (mode !== currentMode) {
    requiredFlag(flags, 'by', 'Cambiar voice_mode exige --by <nombre> (decisión del operador).');
    rmSync(join(pieceDir, 'voice', 'audio.wav'), { force: true });
    setVoiceMode(pieceDir, mode);
  }

  const beats = readBeats(pieceDir);
  if (!beats || beats.length === 0) {
    throw blocked('beats-missing', 'No hay beats: genera `beats.md` antes de la voz.');
  }
  const text = beats.map((beat) => beat.text).join('\n\n');

  const outPath = join(pieceDir, 'voice', 'audio.wav');
  const voicesConfig = loadVoicesConfig();
  const result = resolveVoice({
    pieceDir,
    pieceId: piece,
    mode,
    text,
    voiceId: voicesConfig.brand_voice?.voice_id ?? 'em_alex',
    outPath,
    voicesConfig,
    spentUsd: monthCost(PATHS.projects)
  });
  logResolution(pieceDir, mode, result, text, result.skips ?? []);

  const metrics = wavMetrics(outPath);
  const skips = (result.skips ?? []).map((skip) => `${skip.provider}:${skip.reason}`).join(', ');
  process.stdout.write(
    `Voz — ${piece}: ${result.provider}` +
      `${result.fromCache ? ` (cache de ${result.providerOrigin})` : ` (${result.providerOrigin})`}` +
      ` · ${metrics.duration_s.toFixed(3)}s · rms ${metrics.rms.toFixed(4)}` +
      ` · ${metrics.sampleRate} Hz · cost ${result.cost} USD\n` +
      (skips ? `  Saltos: ${skips}\n` : '')
  );
  return 0;
}

/**
 * Etapa `timings` (RF-45…RF-49): alinea el WAV con el texto exacto de los beats
 * mediante faster-whisper local y emite un `words.json` único. Si ya existe uno
 * atado al mismo audio y guion, no vuelve a alinear (idempotente).
 */
function handleTimings({ piece }) {
  const pieceDir = pieceDirOf(piece);
  const beats = readBeats(pieceDir);
  if (!beats || beats.length === 0) {
    throw blocked('beats-missing', 'No hay beats: genera `beats.md` antes de los timings.');
  }

  const audioPath = join(pieceDir, 'voice', 'audio.wav');
  if (!existsSync(audioPath)) {
    throw blocked('voice-missing', 'Falta voice/audio.wav: ejecuta `stage voice` antes.');
  }

  const text = beats.map((beat) => beat.text).join('\n\n');
  const expected = scriptTokens(text);
  const duration_s = wavMetrics(audioPath).duration_s;
  const scriptDigest = scriptHash(text);
  const audioDigest = audioHash(audioPath);

  const existing = readWords(pieceDir);
  const meta = readWordsMeta(pieceDir);
  const upToDate =
    existing !== null &&
    meta !== null &&
    meta.script_sha256 === scriptDigest &&
    meta.audio_sha256 === audioDigest &&
    coverage(existing, expected, { duration_s }).ok;

  let words;
  if (upToDate) {
    words = existing;
  } else {
    const aligned = alignAudio({ audioPath, text });
    const check = coverage(aligned.words, expected, { duration_s });
    if (!check.ok) {
      throw blocked(check.reason, `Timings incompletos: ${check.detail}`);
    }
    writeWords(pieceDir, aligned.words);
    writeWordsMeta(pieceDir, {
      audio_sha256: audioDigest,
      script_sha256: scriptDigest,
      duration_s,
      model: 'tiny'
    });
    words = aligned.words;
  }

  const first = words[0];
  const last = words[words.length - 1];
  process.stdout.write(
    `Timings — ${piece}: ${words.length} palabras · ${first.start.toFixed(3)}s→${last.end.toFixed(3)}s` +
      ` · audio ${duration_s.toFixed(3)}s` +
      ` · ${upToDate ? 'sin cambios (cache por hash)' : 'alineación forzada local'}` +
      ` · guion ${scriptDigest.slice(0, 12)}\n`
  );
  return 0;
}

/**
 * Etapa `bank` (RF-58…RF-70): alta de recursos y validación del índice.
 * `--verify` no necesita `--piece`; el alta sí lo usa para `added_by_piece`.
 */
function handleBank({ piece, flags }) {
  if (flags.verify) {
    const index = readIndex();
    const result = verifyIndex(index);
    if (!result.ok) {
      const detail = result.errors.map((error) => `${error.id}:${error.reason}`).join(', ');
      throw blocked('bank-invalid', `Banco inválido (${result.errors.length}): ${detail}`);
    }
    process.stdout.write(`Banco — ${index.clips.length} recurso(s) válidos, 0 error(es).\n`);
    return 0;
  }

  if (flags.add === undefined || flags.add === true) {
    throw new UsageError('Falta --add <ruta> (o --verify para validar el banco).');
  }
  const kind = requiredFlag(flags, 'kind', 'Falta --kind images|objects|motion|audio|fonts|refs.');
  const license = requiredFlag(flags, 'license', 'Falta --license del enum de N-2.');

  const addPath = String(flags.add);
  const filePath = kind === 'refs' ? addPath : resolve(process.cwd(), addPath);
  const licenseFile = optionalFlag(flags, 'license-file');
  const duration = optionalFlag(flags, 'duration');

  let entry;
  try {
    entry = ingestClip({
      filePath,
      kind,
      license,
      credit: optionalFlag(flags, 'credit'),
      provenance: provenanceFromFlags(flags),
      tags: optionalFlag(flags, 'tags'),
      piece,
      licenseFile: licenseFile ? resolve(process.cwd(), licenseFile) : undefined,
      url: optionalFlag(flags, 'url'),
      duration: duration === undefined ? undefined : Number(duration)
    });
  } catch (error) {
    const reason = error.code ?? 'bank-error';
    throw blocked(reason, `Alta rechazada [${reason}]: ${error.message}`);
  }

  process.stdout.write(
    `Banco — ${entry.id}: ${entry.kind} · ${entry.license}` +
      `${entry.credit ? ` · ${entry.credit}` : ''}` +
      ` · ${entry.duration === null ? 'sin duración' : `${entry.duration}s`}` +
      ` · ${entry.files.length > 0 ? entry.files[0] : entry.url}` +
      ` · pieza ${entry.added_by_piece ?? 'ninguna'}\n`
  );
  return 0;
}

function renderStamp(date = new Date()) {
  const iso = date.toISOString().replace(/[-:.]/g, '');
  return `${iso.slice(0, 8)}-${iso.slice(9, 15)}-${iso.slice(15, 18)}`;
}

/**
 * Etapa `render` (RF-50…RF-57): elige motor registrado, normaliza la voz a
 * −16 LUFS, mezcla a −14 LUFS con pico ≤ −1 dBTP, renderiza en el motor y
 * verifica RF-54 antes de aceptar el MP4. Un fallo borra la salida: no hay
 * render aprobado ni sidecars (RF-55).
 */
function handleRender({ piece, flags }) {
  const pieceDir = pieceDirOf(piece);
  const brief = readBrief(pieceDir) ?? {};
  const engine = typeof flags.engine === 'string' ? flags.engine.trim() : brief.engine;
  if (engine !== 'board' && engine !== 'film') {
    throw blocked(
      'render-engine-missing',
      'El render exige `engine board|film` en brief.md (o `--engine`).'
    );
  }

  const beats = readBeats(pieceDir);
  if (!beats || beats.length === 0) {
    throw blocked('beats-missing', 'No hay beats: genera `beats.md` antes del render.');
  }
  const words = readWords(pieceDir);
  if (!words || words.length === 0) {
    throw blocked('timings-missing', 'Falta words.json: ejecuta `stage timings` antes del render.');
  }
  const voicePath = join(pieceDir, 'voice', 'audio.wav');
  if (!existsSync(voicePath)) {
    throw blocked('voice-missing', 'Falta voice/audio.wav: ejecuta `stage voice` antes del render.');
  }

  const text = beats.map((beat) => beat.text).join('\n\n');
  const coverageCheck = coverage(words, scriptTokens(text), {
    duration_s: wavMetrics(voicePath).duration_s
  });
  if (!coverageCheck.ok) {
    throw blocked(coverageCheck.reason, `Timings inválidos: ${coverageCheck.detail}`);
  }

  const targetDuration = Number(brief.target_duration);
  if (!Number.isFinite(targetDuration) || targetDuration <= 0) {
    throw blocked('render-target-duration', 'brief.md no declara un target_duration válido.');
  }
  const voiceDuration = wavMetrics(voicePath).duration_s;
  if (voiceDuration > targetDuration + RENDER_TOLERANCE_S) {
    throw blocked(
      'render-target-short',
      `La voz dura ${voiceDuration.toFixed(3)}s y target_duration ${targetDuration}s: no cabría en ±150 ms.`
    );
  }

  const clipFlag = optionalFlag(flags, 'clips');
  const clipIds = clipFlag ? clipFlag.split(',').map((id) => id.trim()).filter(Boolean) : undefined;
  const inputs = resolveInputs({ index: readIndex(), piece, clipIds });
  if (!inputs.ok) {
    throw blocked(inputs.reason, inputs.message);
  }

  const config = loadEngineConfig();
  const probe = requireOperational(engine, { config });
  const identity = renderIdentity();

  const renderId = `${renderStamp()}-${engine}`;
  const renderDir = join(pieceDir, 'out', renderId);
  const workDir = join(PATHS.out, 'work', renderId);
  mkdirSync(renderDir, { recursive: true });
  mkdirSync(workDir, { recursive: true });

  try {
    const voiceNorm = join(workDir, 'voice-16lufs.wav');
    const voiceMetrics = normalizeVoice(voicePath, voiceNorm);
    const mixPath = join(workDir, 'mix-14lufs.wav');
    const mixMetrics = mixVoice(voiceNorm, mixPath);
    const paddedPath = padAudio(mixPath, join(workDir, 'mix-duration.wav'), targetDuration);

    const scene = buildScene({
      renderId,
      engine,
      duration_s: targetDuration,
      title: brief.topic ?? piece,
      audio: paddedPath,
      words,
      clips: inputs.clips,
      identity
    });

    const inputPath = join(workDir, 'scene.json');
    const videoPath = join(renderDir, 'video.mp4');
    const rendered =
      engine === 'board'
        ? renderBoard({ scene, inputPath, outputPath: videoPath, config })
        : renderFilm({ scene, inputPath, outputPath: videoPath, config });

    const media = probeRenderMedia(videoPath);
    const mixLoudness = measureLoudness(videoPath);
    const meta = {
      ...media,
      loudness: {
        voice_lufs: voiceMetrics.integrated_lufs,
        voice_peak_dbtp: voiceMetrics.true_peak_dbtp,
        mix_lufs: mixLoudness.integrated_lufs,
        mix_peak_dbtp: mixLoudness.true_peak_dbtp
      },
      subtitle_offset_ms: cueOffsetMs(scene.words, words)
    };

    const verdict = verifyRenderMeta(meta, { targetDuration });
    if (!verdict.ok) {
      throw blocked(verdict.reason, `Render fallido [${verdict.reason}]: ${verdict.detail}`);
    }

    const decisionAt = new Date().toISOString();
    const renderJson = {
      render_id: renderId,
      engine,
      engine_version: probe.version,
      engine_reason: brief.engine_reason ?? null,
      engine_decision_by:
        typeof flags.by === 'string'
          ? flags.by.trim()
          : brief.engine_decision_by ?? 'operador',
      engine_decision_at: decisionAt,
      piece,
      created_at: decisionAt,
      target_duration: targetDuration,
      duration_s: meta.duration_s,
      format: { width: meta.width, height: meta.height, fps: 30 },
      video: {
        codec: meta.video_codec,
        bytes: meta.bytes,
        non_black: meta.non_black,
        y_avg: meta.y_avg,
        y_max: meta.y_max
      },
      audio: {
        codec: meta.audio_codec,
        non_silent: meta.non_silent,
        max_volume_db: meta.max_volume_db,
        mix_gain_db: mixMetrics.gain_db
      },
      loudness: {
        ...meta.loudness,
        target_voice_lufs: LOUDNESS.voice_lufs,
        target_mix_lufs: LOUDNESS.mix_lufs,
        tolerance_lu: LOUDNESS.tolerance_lu,
        peak_dbtp: LOUDNESS.peak_dbtp
      },
      subtitle_offset_ms: meta.subtitle_offset_ms,
      subtitle_tolerance_ms: SUBTITLE_TOLERANCE_MS,
      identity,
      clips: inputs.clips.map((clip) => ({
        id: clip.id,
        license: clip.license,
        duration: clip.duration,
        frame: clip.frame
      })),
      cues: scene.words.length
    };

    writeFileSync(join(renderDir, 'render.json'), `${JSON.stringify(renderJson, null, 2)}\n`);
    writeFileSync(join(renderDir, 'cues.json'), `${JSON.stringify(scene.words, null, 2)}\n`);
    rmSync(workDir, { recursive: true, force: true });

    process.stdout.write(
      `Render — ${piece} · ${engine} (${probe.version})\n` +
        `  ${renderDir}\\video.mp4 · ${meta.duration_s.toFixed(3)}s · ${meta.width}x${meta.height} · ` +
        `${meta.video_codec}/${meta.audio_codec} · ${meta.bytes} bytes\n` +
        `  Loudness: voz ${meta.loudness.voice_lufs} LUFS / pico ${meta.loudness.voice_peak_dbtp} dBTP · ` +
        `mezcla ${meta.loudness.mix_lufs} LUFS / pico ${meta.loudness.mix_peak_dbtp} dBTP · ` +
        `desfase ${meta.subtitle_offset_ms} ms\n` +
        `  Clips: ${inputs.clips.map((clip) => clip.id).join(', ') || 'ninguno'} · cues ${scene.words.length}\n` +
        `  ${rendered.engine} · verificado RF-54\n`
    );
    return 0;
  } catch (error) {
    rmSync(renderDir, { recursive: true, force: true });
    rmSync(workDir, { recursive: true, force: true });
    throw error;
  }
}

function optionalFlag(flags, key) {
  const value = flags[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

/** Construye `provenance` desde `--provenance` (JSON o nota) y los booleanos. */
function provenanceFromFlags(flags) {
  const raw = flags.provenance;
  let base = {};
  if (typeof raw === 'string' && raw.trim() !== '') {
    const value = raw.trim();
    base = value.startsWith('{') ? JSON.parse(value) : { note: value };
  }
  const sourceUrl = optionalFlag(flags, 'source-url');
  if (sourceUrl && !base.source) base.source = sourceUrl;
  if (flags['ai-generated']) base.ai_generated = true;
  if (flags['contains-real-person']) base.contains_real_person = true;
  return base;
}

/** Registro de etapas implementadas. T4+ añade entradas aquí. */
const HANDLERS = Object.freeze({
  research: handleResearch,
  script: handleScript,
  beats: handleBeats,
  approve: handleApprove,
  voice: handleVoice,
  timings: handleTimings,
  bank: handleBank,
  render: handleRender
});

export function runStage(argv) {
  const { flags, positionals } = parseArgs(argv);
  const stageName = positionals[0];

  if (!stageName) {
    throw new UsageError(`Falta la etapa. Etapas: ${STAGE_NAMES.join('|')}.`);
  }
  if (!STAGE_NAMES.includes(stageName)) {
    throw new UsageError(`Etapa desconocida: ${stageName}. Etapas: ${STAGE_NAMES.join('|')}.`);
  }
  if (flags.piece === undefined || flags.piece === true || String(flags.piece).trim() === '') {
    const verifyBank = stageName === 'bank' && flags.verify === true;
    if (!verifyBank) {
      throw new UsageError('--piece <NNN-slug> es obligatorio en `stage` (salvo `bank --verify`).');
    }
  }

  const handler = HANDLERS[stageName];
  if (!handler) {
    throw blocked(
      'stage-not-implemented',
      `La etapa "${stageName}" aún no está implementada (llega en una tarea posterior del plan).`
    );
  }

  return handler({ piece: String(flags.piece), flags });
}
