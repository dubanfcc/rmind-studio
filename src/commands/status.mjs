import { join } from 'node:path';
import { parseArgs } from '../core/args.mjs';
import { PATHS } from '../core/paths.mjs';
import { evaluateStages } from '../pieces/lifecycle.mjs';
import { readBrief } from '../pieces/layout.mjs';
import { listPieceIds } from '../pieces/slug.mjs';
import { monthCost, pieceCost } from '../budget/ledger.mjs';

function statusOf(pieceId) {
  const pieceDir = join(PATHS.projects, pieceId);
  const brief = readBrief(pieceDir);
  return {
    piece: pieceId,
    voice_mode: brief?.voice_mode ?? null,
    cost: {
      piece_usd: pieceCost(pieceDir),
      month_usd: monthCost(PATHS.projects)
    },
    stages: evaluateStages(pieceDir)
  };
}

function printHuman(status) {
  const lines = [
    `${status.piece}  voice_mode=${status.voice_mode ?? 'desconocido'}  ` +
      `cost=${status.cost.piece_usd.toFixed(2)}/${status.cost.month_usd.toFixed(2)} USD (pieza/mes)`
  ];
  for (const stage of status.stages) {
    const reason = stage.reason ? ` (${stage.reason})` : '';
    lines.push(`  ${stage.name.padEnd(9)} ${stage.state.padEnd(7)} ${stage.artifact}${reason}`);
  }
  process.stdout.write(`${lines.join('\n')}\n`);
}

/**
 * `status` devuelve 0 siempre que la consulta se ejecute, aunque haya etapas
 * blocked/failed (RF-5, RF-19). Una pieza inexistente da etapas `missing`.
 */
export function runStatus(argv) {
  const { flags, positionals } = parseArgs(argv);
  const wantsJson = Boolean(flags.json);
  const pieceId = flags.piece ?? positionals[0];

  if (!pieceId) {
    const ids = listPieceIds(PATHS.projects);
    const pieces = ids.map((id) => {
      const status = statusOf(id);
      return { ...status, stages: status.stages.map((stage) => ({ ...stage })) };
    });
    const monthUsd = monthCost(PATHS.projects);
    if (wantsJson) {
      process.stdout.write(`${JSON.stringify({ pieces, month_usd: monthUsd }, null, 2)}\n`);
    } else if (pieces.length === 0) {
      process.stdout.write('No hay piezas todavía. Crea una con `studio new`.\n');
    } else {
      for (const status of pieces) printHuman(status);
    }
    return 0;
  }

  const status = statusOf(String(pieceId));
  if (wantsJson) {
    process.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
  } else {
    printHuman(status);
  }
  return 0;
}
