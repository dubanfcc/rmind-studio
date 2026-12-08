import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readBrief } from './layout.mjs';

/** Grafo único de etapas (RF-17). `approve` es la puerta entre beats y voz. */
export const STAGES = Object.freeze([
  { name: 'brief', artifact: 'brief.md', validate: validateBrief },
  { name: 'research', artifact: 'research.md' },
  { name: 'script', artifact: 'script.md' },
  { name: 'beats', artifact: 'beats.md' },
  { name: 'approve', artifact: 'approval.json', validate: validateApproval },
  { name: 'voice', artifact: 'voice/audio.wav' },
  { name: 'timings', artifact: 'words.json' },
  { name: 'render', artifact: 'out/<render-id>/video.mp4', render: true },
  { name: 'gate', artifact: 'gate.json' },
  { name: 'publish', artifact: 'subtitles.srt' }
]);

function safeJson(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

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

function validateApproval(pieceDir) {
  const approval = safeJson(join(pieceDir, 'approval.json'));
  if (!approval) return { ok: false, reason: 'approval-invalid' };
  if (typeof approval.beats_sha256 !== 'string' || approval.beats_sha256 === '') {
    return { ok: false, reason: 'approval-pending' };
  }
  if (!approval.approved_by || !approval.approved_at) {
    return { ok: false, reason: 'approval-incomplete' };
  }
  return { ok: true };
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
 * No lanza: los archivos malformados producen `blocked` con motivo.
 */
export function evaluateStages(pieceDir) {
  const pieceExists = existsSync(pieceDir);
  const renderPath = pieceExists ? findRender(pieceDir) : null;
  const result = [];
  let previous = null;

  for (const stage of STAGES) {
    const present = pieceExists && isPresent(stage, pieceDir, renderPath);
    let state;
    let reason = null;

    if (!present) {
      state = 'missing';
      reason = pieceExists ? 'artifact-missing' : 'piece-missing';
    } else {
      const validation = stage.validate ? stage.validate(pieceDir) : { ok: true };
      if (!validation.ok) {
        state = 'blocked';
        reason = validation.reason;
      } else if (previous && previous.state !== 'ready') {
        state = 'blocked';
        reason = `${previous.name}-${previous.state}`;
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
