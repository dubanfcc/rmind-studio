#!/usr/bin/env node
import { USAGE } from './core/usage.mjs';
import { exitCodeFor } from './core/errors.mjs';
import { runNew } from './commands/new.mjs';
import { runStage } from './commands/stage.mjs';
import { runStatus } from './commands/status.mjs';
import { runSmokeEngines } from './commands/smoke-engines.mjs';
import { verifyEnv } from './verify/env.mjs';

/** Tabla estática de subcomandos (RF-5). */
const COMMANDS = {
  new: runNew,
  stage: runStage,
  status: runStatus,
  'smoke:engines': () => runSmokeEngines(),
  'verify:env': (argv) => verifyEnv({ argv })
};

async function main(argv) {
  const [name, ...rest] = argv;

  if (!name || name === '--help' || name === '-h' || name === 'help') {
    process.stdout.write(`${USAGE}\n`);
    return name === undefined ? 2 : 0;
  }

  const command = COMMANDS[name];
  if (!command) {
    process.stderr.write(`Subcomando desconocido: ${name}\n\n${USAGE}\n`);
    return 2;
  }

  return command(rest);
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`Error: ${error?.message ?? error}\n`);
  process.exitCode = exitCodeFor(error);
}
