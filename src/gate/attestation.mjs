import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Casillas del checklist de autenticidad N-9 (9 puntos). */
export const N9_CELL_IDS = Object.freeze(['1', '2', '3', '4', '5', '6', '7', '8', '9']);

/** `attestation.json` nace con las 9 casillas en `null`; el gate es T8. */
export function emptyAttestation() {
  const cells = {};
  for (const id of N9_CELL_IDS) cells[id] = null;
  return { cells };
}

export function readAttestation(pieceDir) {
  const file = join(pieceDir, 'attestation.json');
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** Atestación completa de la casilla 1 (RF-32); no decide el gate todavía. */
export function isAttested(attestation) {
  const cell = attestation?.cells?.['1'];
  return Boolean(cell && cell.attested_by && cell.attested_at && cell.evidence_note);
}
