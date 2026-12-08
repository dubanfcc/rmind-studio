import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PATHS } from './paths.mjs';

function isFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function isDir(p) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Modelo faster-whisper `tiny` cacheado en audio/models/whisper/ (fuera de git).
 * faster-whisper escribe model.bin + config.json + tokenizer.json.
 */
export function isWhisperModelReady(dir = PATHS.modelsWhisper) {
  return (
    isFile(join(dir, 'model.bin')) &&
    isFile(join(dir, 'config.json')) &&
    isFile(join(dir, 'tokenizer.json'))
  );
}

/**
 * Snapshot de Kokoro-82M ONNX cacheado en audio/models/kokoro/ (fuera de git).
 * Layout de `onnx-community/Kokoro-82M-v1.0-ONNX`: onnx/model*.onnx + voices/*.bin.
 */
export function isKokoroModelReady(dir = PATHS.modelsKokoro) {
  if (!isFile(join(dir, 'config.json'))) return false;
  if (!isFile(join(dir, 'tokenizer.json'))) return false;

  const onnxDir = join(dir, 'onnx');
  if (!isDir(onnxDir)) return false;
  if (!readdirSync(onnxDir).some((f) => /^model.*\.onnx$/.test(f))) return false;

  const voicesDir = join(dir, 'voices');
  if (!isDir(voicesDir)) return false;
  return readdirSync(voicesDir).some((f) => f.endsWith('.bin'));
}
