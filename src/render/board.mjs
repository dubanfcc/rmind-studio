import { writeFileSync } from 'node:fs';
import { runEngine } from './engines.mjs';

/** Entrega la escena al motor `board` (HyperFrames) y devuelve el MP4 (RF-50). */
export function renderBoard({ scene, inputPath, outputPath, config }) {
  writeFileSync(inputPath, `${JSON.stringify(scene, null, 2)}\n`);
  return runEngine('board', { input: inputPath, output: outputPath, config });
}
