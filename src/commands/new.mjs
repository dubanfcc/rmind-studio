import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from '../core/args.mjs';
import { UsageError } from '../core/errors.mjs';
import { PATHS } from '../core/paths.mjs';
import {
  assertUniqueSlug,
  buildPieceId,
  nextNumber,
  slugify
} from '../pieces/slug.mjs';
import { createPiece } from '../pieces/artifacts.mjs';

const ENGINES = new Set(['board', 'film']);

function required(flags, key, message) {
  const value = flags[key];
  if (value === undefined || value === true || String(value).trim() === '') {
    throw new UsageError(message);
  }
  return String(value).trim();
}

export function runNew(argv) {
  const { flags } = parseArgs(argv);

  const topic = required(flags, 'topic', 'Falta --topic "<tema>".');
  const engine = required(flags, 'engine', 'Falta --engine board|film.');
  if (!ENGINES.has(engine)) {
    throw new UsageError(`--engine inválido: ${engine}. Usa board o film.`);
  }
  const engineReason = required(
    flags,
    'engine-reason',
    'Falta --engine-reason "<motivo>" (RF-51).'
  );
  const by =
    flags.by && flags.by !== true ? String(flags.by).trim() : 'operador';

  const targetDuration =
    flags['target-duration'] === undefined ? 30 : Number(flags['target-duration']);
  if (!Number.isFinite(targetDuration) || targetDuration <= 0) {
    throw new UsageError('--target-duration debe ser un número mayor que 0.');
  }

  const slug = slugify(topic);
  if (slug === '') {
    throw new UsageError('El tema no produce un slug válido.');
  }

  assertUniqueSlug(PATHS.projects, slug);

  const pieceId = buildPieceId(nextNumber(PATHS.projects), slug);
  const pieceDir = join(PATHS.projects, pieceId);

  const brief = {
    topic,
    engine,
    engine_reason: engineReason,
    engine_decision_by: by,
    engine_decision_at: new Date().toISOString(),
    variation_note: '',
    hook_provenance: 'manual',
    target_duration: targetDuration,
    voice_mode: 'test'
  };

  mkdirSync(PATHS.projects, { recursive: true });
  const artifacts = createPiece({ pieceDir, brief });

  process.stdout.write(`Pieza creada: projects/${pieceId}\n`);
  process.stdout.write(`Artefactos (${artifacts.length}): ${artifacts.join(', ')}\n`);
  process.stdout.write(`Modo de voz: ${brief.voice_mode} (cambia a production por decisión explícita)\n`);
  return 0;
}
