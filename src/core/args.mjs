/** Flags sin valor propio (se activan con `--flag`). */
const BOOLEAN_FLAGS = new Set([
  'json',
  'offline',
  'keep',
  'verify',
  'check-links',
  'help',
  'ai-generated',
  'contains-real-person'
]);

/**
 * Parser mínimo de argumentos: `--clave valor`, `--clave=valor` y banderas.
 * Los flags desconocidos seguidos de otro `--` se tratan como banderas.
 */
export function parseArgs(argv = []) {
  const flags = {};
  const positionals = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (typeof arg !== 'string' || !arg.startsWith('--')) {
      positionals.push(arg);
      continue;
    }

    const equals = arg.indexOf('=');
    if (equals !== -1) {
      flags[arg.slice(2, equals)] = arg.slice(equals + 1);
      continue;
    }

    const key = arg.slice(2);
    const next = argv[index + 1];
    if (BOOLEAN_FLAGS.has(key) || next === undefined || String(next).startsWith('--')) {
      flags[key] = true;
    } else {
      flags[key] = next;
      index += 1;
    }
  }

  return { flags, positionals };
}
