import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from '../core/args.mjs';
import { StudioError, UsageError } from '../core/errors.mjs';
import { PATHS } from '../core/paths.mjs';
import { readBrief } from '../pieces/layout.mjs';
import { importResearch, readResearch } from '../research/sources.mjs';
import { checkHook, readScript, validateClaims } from '../script/claims.mjs';
import { writeBeats } from '../script/beats.mjs';
import { writeApproval } from '../script/approval.mjs';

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

/** Registro de etapas implementadas. T4+ añade entradas aquí. */
const HANDLERS = Object.freeze({
  research: handleResearch,
  script: handleScript,
  beats: handleBeats,
  approve: handleApprove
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
    throw new UsageError('--piece <NNN-slug> es obligatorio en `stage`.');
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
