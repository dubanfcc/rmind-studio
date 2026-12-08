import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { StudioError } from '../core/errors.mjs';
import { beatsHash, readBeats } from './beats.mjs';

export const APPROVAL_FILE = 'approval.json';

export function readApproval(pieceDir) {
  const file = join(pieceDir, APPROVAL_FILE);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** Escribe `approval.json` con el hash de los beats vigentes (RF-28). */
export function writeApproval(pieceDir, { by, at = new Date().toISOString() } = {}) {
  const beats = readBeats(pieceDir);
  if (!beats || beats.length === 0) {
    throw new StudioError('No hay beats para aprobar: genera `beats.md` primero.', {
      code: 'beats-missing'
    });
  }
  const approval = { beats_sha256: beatsHash(beats), approved_by: by, approved_at: at };
  writeFileSync(join(pieceDir, APPROVAL_FILE), `${JSON.stringify(approval, null, 2)}\n`);
  return approval;
}

/**
 * Recomputa el hash y lo compara con `approval.json` antes de voz/render
 * (RF-29/RF-30). Devuelve `{ ok, reason }` sin lanzar.
 */
export function checkApproval(pieceDir) {
  const approval = readApproval(pieceDir);
  if (!approval || typeof approval.beats_sha256 !== 'string' || approval.beats_sha256 === '') {
    return { ok: false, reason: 'approval-pending' };
  }

  const beats = readBeats(pieceDir);
  if (!beats) return { ok: false, reason: 'beats-missing' };
  if (beatsHash(beats) !== approval.beats_sha256) {
    return { ok: false, reason: 'approval-stale' };
  }
  if (!approval.approved_by || !approval.approved_at) {
    return { ok: false, reason: 'approval-incomplete' };
  }
  return { ok: true };
}
