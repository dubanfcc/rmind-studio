import { writeFileSync } from 'node:fs';
import { runEngine } from './engines.mjs';

/** Entrega la escena al motor `film` (cinematic-skill) y devuelve el MP4 (RF-50). */
export function renderFilm({ scene, inputPath, outputPath, config }) {
  writeFileSync(inputPath, `${JSON.stringify(scene, null, 2)}\n`);
  return runEngine('film', { input: inputPath, output: outputPath, config });
}
