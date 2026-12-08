import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

function roundUsd(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function utcMonth(date = new Date()) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Líneas de `voice/voice.log` (JSONL) de una pieza. Ignora líneas corruptas. */
export function readVoiceLog(pieceDir) {
  const file = join(pieceDir, 'voice', 'voice.log');
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

/** Costo acumulado de una pieza en USD (RF-83). */
export function pieceCost(pieceDir) {
  const total = readVoiceLog(pieceDir).reduce((sum, entry) => sum + (Number(entry.cost) || 0), 0);
  return roundUsd(total);
}

/** Costo acumulado del mes natural UTC en USD (RF-83). */
export function monthCost(projectsDir, month = utcMonth()) {
  if (!existsSync(projectsDir)) return 0;
  let total = 0;
  for (const entry of readdirSync(projectsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const pieceDir = join(projectsDir, entry.name);
    for (const line of readVoiceLog(pieceDir)) {
      if (typeof line.at === 'string' && line.at.startsWith(month)) {
        total += Number(line.cost) || 0;
      }
    }
  }
  return roundUsd(total);
}
