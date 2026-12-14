import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { synthViaPython } from '../voice/adapters/kokoro.mjs';
import { padAudio } from '../audio/loudness.mjs';
import { scriptTokens } from '../audio/words.mjs';
import { frameForClip } from '../render/inputs.mjs';

export const SMOKE_DURATION_S = 3;
export const SMOKE_TEXT = 'Respira hondo y suelta el aire despacio.';

function ffmpeg(args) {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...args], {
    encoding: 'utf8',
    windowsHide: true
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`ffmpeg de smoke falló: ${(result.stderr ?? '').trim().split('\n')[0]}`);
  }
}

/**
 * Material de smoke (RF-80): un clip sintético `owned` con
 * `ai_generated = false` generado por ffmpeg y una voz Kokoro real de 3 s sin
 * caché ni crédito (RF-82). Nada de esto entra al banco ni al histórico.
 */
export function makeSmokeFixtures(dir, { voiceId = 'em_alex' } = {}) {
  mkdirSync(dir, { recursive: true });

  const clipPath = join(dir, 'smoke-owned.mp4');
  ffmpeg([
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=640x360:rate=30',
    '-t',
    String(SMOKE_DURATION_S),
    '-pix_fmt',
    'yuv420p',
    '-c:v',
    'libx264',
    clipPath
  ]);

  const rawVoice = join(dir, 'kokoro-raw.wav');
  const voicePath = join(dir, 'kokoro.wav');
  synthViaPython({ text: SMOKE_TEXT, voiceId, outPath: rawVoice, speed: 1, lang: 'es' });
  padAudio(rawVoice, voicePath, SMOKE_DURATION_S);

  const tokens = scriptTokens(SMOKE_TEXT);
  const step = SMOKE_DURATION_S / tokens.length;
  const words = tokens.map((token, index) => ({
    word: token.word,
    start: Math.round(index * step * 1000) / 1000,
    end: Math.round((index + 1) * step * 1000) / 1000
  }));

  return {
    duration_s: SMOKE_DURATION_S,
    clip: {
      id: 'smoke-owned',
      kind: 'motion',
      license: 'owned',
      credit: null,
      duration: SMOKE_DURATION_S,
      file: clipPath,
      frame: frameForClip({ id: 'smoke-owned' })
    },
    voice: voicePath,
    words
  };
}
