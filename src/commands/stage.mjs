import { parseArgs } from '../core/args.mjs';
import { StudioError, UsageError } from '../core/errors.mjs';

/** Etapas del contrato (plan §3). Se implementan en tareas posteriores. */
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

/** Registro de etapas implementadas. T3+ añade entradas aquí. */
const HANDLERS = Object.freeze({});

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
    const error = new StudioError(
      `La etapa "${stageName}" aún no está implementada (llega en una tarea posterior del plan).`
    );
    error.code = 'stage-not-implemented';
    throw error;
  }

  return handler({ piece: String(flags.piece), flags });
}
