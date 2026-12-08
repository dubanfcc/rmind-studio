import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readBrief } from './layout.mjs';
import { evaluateResearchGate, readResearch } from '../research/sources.mjs';
import { checkHook, readScript, validateClaims } from '../script/claims.mjs';
import { readBeats } from '../script/beats.mjs';
import { checkApproval } from '../script/approval.mjs';
import {
  audioHash,
  coverage,
  readWords,
  readWordsMeta,
  scriptHash,
  scriptTokens
} from '../audio/words.mjs';
import { wavMetrics } from '../voice/wav.mjs';

/** Grafo único de etapas (RF-17). `approve` es la puerta entre beats y voz. */
export const STAGES = Object.freeze([
  { name: 'brief', artifact: 'brief.md', validate: validateBrief },
  { name: 'research', artifact: 'research.md', validate: validateResearch },
  { name: 'script', artifact: 'script.md', validate: validateScript },
  { name: 'beats', artifact: 'beats.md', validate: validateBeats },
  { name: 'approve', artifact: 'approval.json', validate: checkApproval },
  { name: 'voice', artifact: 'voice/audio.wav' },
  { name: 'timings', artifact: 'words.json', validate: validateTimings },
  { name: 'render', artifact: 'out/<render-id>/video.mp4', render: true },
  { name: 'gate', artifact: 'gate.json' },
  { name: 'publish', artifact: 'subtitles.srt' }
]);

function validateBrief(pieceDir) {
  const brief = readBrief(pieceDir);
  if (!brief) return { ok: false, reason: 'brief-missing' };
  if (!brief.topic) return { ok: false, reason: 'brief-invalid-topic' };
  if (brief.engine !== 'board' && brief.engine !== 'film') {
    return { ok: false, reason: 'brief-invalid-engine' };
  }
  if (!brief.engine_reason) return { ok: false, reason: 'brief-invalid-engine-reason' };
  if (brief.voice_mode !== 'test' && brief.voice_mode !== 'production') {
    return { ok: false, reason: 'brief-invalid-voice-mode' };
  }
  return { ok: true };
}

function validateResearch(pieceDir) {
  const research = readResearch(pieceDir);
  if (!research.exists) return { ok: false, reason: 'research-missing' };
  const gate = evaluateResearchGate(research.sources);
  return gate.ok ? { ok: true } : { ok: false, reason: gate.reason };
}

function validateScript(pieceDir) {
  const brief = readBrief(pieceDir) ?? {};
  const hook = checkHook(brief.hook_provenance);
  if (!hook.ok) return { ok: false, reason: hook.reason };

  const script = readScript(pieceDir);
  if (!script.exists) return { ok: false, reason: 'script-missing' };

  const sourceIds = new Set(readResearch(pieceDir).sources.map((source) => source.id));
  const claims = validateClaims(script.claims, sourceIds);
  return claims.ok ? { ok: true } : { ok: false, reason: claims.reason };
}

function validateBeats(pieceDir) {
  const beats = readBeats(pieceDir);
  if (!beats) return { ok: false, reason: 'beats-missing' };
  if (beats.length === 0) return { ok: false, reason: 'beats-empty' };
  return { ok: true };
}

/**
 * `words.json` válido = cubre todos los beats en orden y está atado al audio y
 * al guion actuales (RF-45…RF-48). Un guion o un WAV distintos lo invalidan.
 */
function validateTimings(pieceDir) {
  const beats = readBeats(pieceDir);
  if (!beats || beats.length === 0) return { ok: false, reason: 'beats-missing' };

  const audioPath = join(pieceDir, 'voice', 'audio.wav');
  if (!existsSync(audioPath)) return { ok: false, reason: 'voice-missing' };

  const words = readWords(pieceDir);
  if (!words) return { ok: false, reason: 'timings-invalid' };

  let duration_s;
  try {
    duration_s = wavMetrics(audioPath).duration_s;
  } catch {
    return { ok: false, reason: 'timings-invalid' };
  }

  const text = beats.map((beat) => beat.text).join('\n\n');
  const meta = readWordsMeta(pieceDir);
  if (meta) {
    if (meta.script_sha256 !== scriptHash(text)) return { ok: false, reason: 'timings-stale' };
    if (meta.audio_sha256 !== audioHash(audioPath)) return { ok: false, reason: 'timings-stale' };
  }

  const result = coverage(words, scriptTokens(text), { duration_s });
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

function findRender(pieceDir) {
  const outDir = join(pieceDir, 'out');
  if (!existsSync(outDir)) return null;
  for (const entry of readdirSync(outDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const relative = join('out', entry.name, 'video.mp4');
    if (existsSync(join(pieceDir, relative))) return relative.split('\\').join('/');
  }
  return null;
}

function isPresent(stage, pieceDir, renderPath) {
  if (stage.render) return renderPath !== null;
  return existsSync(join(pieceDir, stage.artifact));
}

/**
 * Estado por etapa: `ready | missing | blocked | failed` (RF-19).
 * Una etapa sin predecesora vigente queda `blocked` con el motivo heredado
 * (aprobación obsoleta, fuentes insuficientes…). No lanza.
 */
export function evaluateStages(pieceDir) {
  const pieceExists = existsSync(pieceDir);
  const renderPath = pieceExists ? findRender(pieceDir) : null;
  const result = [];
  let previous = null;

  for (const stage of STAGES) {
    let state;
    let reason = null;

    if (!pieceExists) {
      state = 'missing';
      reason = 'piece-missing';
    } else if (previous && previous.state !== 'ready') {
      state = 'blocked';
      reason =
        previous.state === 'missing'
          ? `${previous.name}-missing`
          : previous.reason ?? `${previous.name}-${previous.state}`;
    } else if (!isPresent(stage, pieceDir, renderPath)) {
      state = 'missing';
      reason = 'artifact-missing';
    } else {
      const validation = stage.validate ? stage.validate(pieceDir) : { ok: true };
      if (!validation.ok) {
        state = 'blocked';
        reason = validation.reason;
      } else {
        state = 'ready';
      }
    }

    const artifact = stage.render && renderPath ? renderPath : stage.artifact;
    const entry = { name: stage.name, state, reason, artifact };
    result.push(entry);
    previous = entry;
  }

  return result;
}
