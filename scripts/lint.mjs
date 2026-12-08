import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { STUDIO_ROOT } from '../src/core/paths.mjs';

// Directorios ignorados: dependencias, git, venv y media (modelos/binarios).
const SKIP_DIRS = new Set(['node_modules', '.git', '.venv', 'clips', 'audio', 'out', 'assets']);

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

function main() {
  const files = walk(STUDIO_ROOT);
  const modules = files.filter((file) => file.endsWith('.mjs'));
  const jsons = files.filter((file) => extname(file) === '.json');

  let errors = 0;

  for (const file of modules) {
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8', windowsHide: true });
    if (result.status !== 0) {
      errors += 1;
      process.stderr.write(`FAIL sintaxis ${relative(STUDIO_ROOT, file)}\n${result.stderr ?? ''}\n`);
    }
  }

  for (const file of jsons) {
    try {
      JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      errors += 1;
      process.stderr.write(`FAIL JSON ${relative(STUDIO_ROOT, file)}: ${error.message}\n`);
    }
  }

  process.stdout.write(`lint: ${modules.length} .mjs, ${jsons.length} .json, ${errors} error(es)\n`);
  return errors === 0 ? 0 : 1;
}

process.exitCode = main();
