import { readFileSync, writeFileSync } from 'node:fs';

/** Lee un WAV mono 16-bit y devuelve `{ sampleRate, samples: Float32Array }`. */
export function readWav16(path) {
  const buffer = readFileSync(path);
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`no es un WAV válido: ${path}`);
  }
  let offset = 12;
  let sampleRate = 0;
  let channels = 1;
  let bits = 16;
  let dataStart = -1;
  let dataLength = 0;

  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      channels = buffer.readUInt16LE(body + 2);
      sampleRate = buffer.readUInt32LE(body + 4);
      bits = buffer.readUInt16LE(body + 14);
    } else if (id === 'data') {
      dataStart = body;
      dataLength = size;
      break;
    }
    offset = body + size + (size % 2);
  }

  if (dataStart === -1) throw new Error(`WAV sin bloque data: ${path}`);
  if (bits !== 16) throw new Error(`solo se admiten WAV 16-bit: ${path}`);
  if (channels < 1) throw new Error(`WAV sin canales: ${path}`);

  const frames = Math.floor(dataLength / 2 / channels);
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    const sample = buffer.readInt16LE(dataStart + i * 2 * channels);
    samples[i] = sample / 32768;
  }
  return { sampleRate, channels, samples };
}

/** Escribe un WAV mono 16-bit a partir de muestras float. */
export function writeWav16(path, samples, sampleRate) {
  const frames = samples.length;
  const data = Buffer.alloc(frames * 2);
  for (let i = 0; i < frames; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    data.writeInt16LE(Math.round(clamped * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([header, data]));
  return frames;
}

/** Concatena varios WAV mono 16-bit (mismo sample rate) en uno. */
export function mergeWavs(paths, outPath) {
  const parts = paths.map((p) => readWav16(p));
  const sampleRate = parts[0]?.sampleRate ?? 24000;
  const total = parts.reduce((sum, part) => sum + part.samples.length, 0);
  const samples = new Float32Array(total);
  let cursor = 0;
  for (const part of parts) {
    samples.set(part.samples, cursor);
    cursor += part.samples.length;
  }
  writeWav16(outPath, samples, sampleRate);
  return { sampleRate, samples: total };
}

/** Métricas de un archivo WAV: duración, RMS y pico. */
export function wavMetrics(path) {
  const { sampleRate, samples } = readWav16(path);
  let sumSq = 0;
  let peak = 0;
  for (const sample of samples) {
    sumSq += sample * sample;
    const abs = Math.abs(sample);
    if (abs > peak) peak = abs;
  }
  const rms = samples.length > 0 ? Math.sqrt(sumSq / samples.length) : 0;
  return { sampleRate, samples: samples.length, duration_s: samples.length / sampleRate, rms, peak };
}
