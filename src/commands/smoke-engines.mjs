import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PATHS } from '../core/paths.mjs';
import { StudioError } from '../core/errors.mjs';
import { buildScene } from '../render/inputs.mjs';
import { loadEngineConfig, probeEngine } from '../render/engines.mjs';
import { renderBoard } from '../render/board.mjs';
import { renderFilm } from '../render/film.mjs';
import { cueOffsetMs, measureLoudness, probeRenderMedia, verifyRenderMeta } from '../render/verify.mjs';
import { mixVoice, normalizeVoice } from '../audio/loudness.mjs';
import { renderIdentity } from '../identity/apply.mjs';
import { makeSmokeFixtures } from '../smoke/fixtures.mjs';

function stamp(date = new Date()) {
  const iso = date.toISOString().replace(/[-:.]/g, '');
  return `${iso.slice(0, 8)}-${iso.slice(9, 15)}-${iso.slice(15, 18)}`;
}

function snapshotBank() {
  const files = [join(PATHS.bank, 'index.json'), join(PATHS.bank, 'history.jsonl')];
  return files.map((file) => (existsSync(file) ? readFileSync(file, 'utf8') : null));
}

function findForbidden(dir, names) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...findForbidden(path, names));
    else if (names.includes(entry.name)) found.push(path);
  }
  return found;
}

/**
 * `smoke:engines` (RF-80…RF-82): render real de 3 s en ambos motores con
 * material `owned` y voz Kokoro de coste 0, y verificación RF-54 de cada MP4.
 * No toca banco/histórico y nunca emite sidecars de publicación.
 */
export async function runSmokeEngines() {
  const outDir = join(PATHS.out, 'smoke', stamp());
  mkdirSync(outDir, { recursive: true });
  const bankBefore = snapshotBank();

  const fixturesDir = join(outDir, 'fixtures');
  const fixtures = makeSmokeFixtures(fixturesDir);
  const identity = renderIdentity();
  const config = loadEngineConfig();
  const engines = ['board', 'film'];
  const results = [];

  const voice = normalizeVoice(fixtures.voice, join(outDir, 'voice-16lufs.wav'));
  const mix = mixVoice(join(outDir, 'voice-16lufs.wav'), join(outDir, 'mix-14lufs.wav'));

  for (const engine of engines) {
    const probe = probeEngine(engine, { config });
    if (!probe.ok) {
      throw new StudioError(
        `smoke:engines falló en el motor "${engine}": no operativo (${probe.detail}).`,
        { code: 'smoke-failed' }
      );
    }

    const workDir = join(outDir, engine);
    mkdirSync(workDir, { recursive: true });
    const videoPath = join(outDir, `${engine}.mp4`);
    const scene = buildScene({
      renderId: `smoke-${engine}`,
      engine,
      duration_s: fixtures.duration_s,
      title: 'SMOKE ENGINES',
      audio: join(outDir, 'mix-14lufs.wav'),
      words: fixtures.words,
      clips: [fixtures.clip],
      identity
    });
    const inputPath = join(workDir, 'scene.json');

    try {
      if (engine === 'board') {
        renderBoard({ scene, inputPath, outputPath: videoPath, config });
      } else {
        renderFilm({ scene, inputPath, outputPath: videoPath, config });
      }
    } catch (error) {
      throw new StudioError(
        `smoke:engines falló en el motor "${engine}": ${error.message}`,
        { code: 'smoke-failed' }
      );
    }

    const media = probeRenderMedia(videoPath);
    const mixLoudness = measureLoudness(videoPath);
    const meta = {
      ...media,
      loudness: {
        voice_lufs: voice.integrated_lufs,
        voice_peak_dbtp: voice.true_peak_dbtp,
        mix_lufs: mixLoudness.integrated_lufs,
        mix_peak_dbtp: mixLoudness.true_peak_dbtp
      },
      subtitle_offset_ms: cueOffsetMs(scene.words, fixtures.words)
    };
    const verdict = verifyRenderMeta(meta, { targetDuration: fixtures.duration_s });
    if (!verdict.ok) {
      throw new StudioError(
        `smoke:engines falló en el motor "${engine}": ${verdict.reason} — ${verdict.detail}`,
        { code: 'smoke-failed' }
      );
    }

    results.push({
      engine,
      engine_version: probe.version,
      file: videoPath,
      duration_s: media.duration_s,
      width: media.width,
      height: media.height,
      video_codec: media.video_codec,
      audio_codec: media.audio_codec,
      bytes: media.bytes,
      loudness: meta.loudness,
      subtitle_offset_ms: meta.subtitle_offset_ms,
      non_black: meta.non_black,
      non_silent: meta.non_silent,
      mix_gain_db: mix.gain_db,
      cost_usd: 0
    });
  }

  const bankAfter = snapshotBank();
  if (JSON.stringify(bankBefore) !== JSON.stringify(bankAfter)) {
    throw new StudioError('smoke:engines modificó bank/index.json o bank/history.jsonl: no debe tocar el banco.', {
      code: 'smoke-bank-touched'
    });
  }
  const forbidden = findForbidden(outDir, ['publish.md', 'subtitles.srt']);
  if (forbidden.length > 0) {
    throw new StudioError(`smoke:engines emitió sidecars prohibidos: ${forbidden.join(', ')}`, {
      code: 'smoke-sidecar'
    });
  }

  writeFileSync(
    join(outDir, 'smoke.json'),
    `${JSON.stringify(
      {
        created_at: new Date().toISOString(),
        voice_provider: 'kokoro-local',
        cost_usd: 0,
        duration_s: fixtures.duration_s,
        engines: results
      },
      null,
      2
    )}\n`
  );

  process.stdout.write(`Smoke de motores — ${outDir}\n`);
  for (const result of results) {
    process.stdout.write(
      `  ${result.engine.padEnd(5)} ${result.engine_version} · ${result.duration_s.toFixed(3)}s · ` +
        `${result.width}x${result.height} · ${result.video_codec}/${result.audio_codec} · ${result.bytes} bytes · ` +
        `voz ${result.loudness.voice_lufs} LUFS · mezcla ${result.loudness.mix_lufs} LUFS · ` +
        `pico ${result.loudness.mix_peak_dbtp} dBTP · desfase ${result.subtitle_offset_ms} ms · cost=0\n`
    );
  }
  process.stdout.write(`  Voz: kokoro-local (free-any) · cero sidecars · banco intacto\n`);
  return 0;
}
