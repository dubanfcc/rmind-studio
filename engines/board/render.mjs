#!/usr/bin/env node
/**
 * Motor `board`: composición HTML/CSS/GSAP renderizada por HyperFrames.
 *
 * Contrato común del estudio: `--version` o `--input <escena.json> --output <mp4>`.
 * La escena trae resolución, duración, voz, cues por palabra, clips del banco e
 * identidad; este adaptador no decide el encuadre, solo lo dibuja (RF-50/RF-53).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const HYPERFRAMES = join(ROOT, 'node_modules', 'hyperframes');

function version() {
  const pkg = JSON.parse(readFileSync(join(HYPERFRAMES, 'package.json'), 'utf8'));
  return `board HyperFrames ${pkg.version}`;
}

function parse(argv) {
  const args = { input: null, output: null };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--version') return { version: true };
    if (argv[index] === '--input') args.input = argv[index + 1];
    if (argv[index] === '--output') args.output = argv[index + 1];
  }
  return args;
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mediaUrl(path) {
  return pathToFileURL(resolve(path)).href;
}

function buildHtml(scene) {
  const { format, duration_s: duration, identity, words, clips, title } = scene;
  const palette = identity.palette;
  const heading = identity.typography.heading;
  const body = identity.typography.body;

  const clipTags = clips
    .map((clip, index) => {
      const start = Math.min(index * 2, Math.max(0, duration - 0.5));
      return `<video class="clip media" src="${mediaUrl(clip.file)}" muted data-start="${start.toFixed(3)}" data-duration="${Math.min(clip.duration ?? 2, duration - start).toFixed(3)}" data-has-audio="false" style="opacity:0.55"></video>`;
    })
    .join('\n      ');

  const wordTags = words
    .map(
      (word, index) =>
        `<div class="word" id="word-${index}" data-start="${word.start.toFixed(3)}" data-duration="${(word.end - word.start).toFixed(3)}">${escapeHtml(word.word)}</div>`
    )
    .join('\n      ');

  const wordTweens = words
    .map(
      (word, index) =>
        `tl.set("#word-${index}", { opacity: 1 }, ${word.start.toFixed(3)});` +
        `tl.set("#word-${index}", { opacity: 0 }, ${word.end.toFixed(3)});`
    )
    .join('\n      ');

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${format.width}, height=${format.height}" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      :root {
        --ground: ${palette.background};
        --ground-alt: ${palette.background_alt};
        --surface: ${palette.surface};
        --accent: ${palette.primary};
        --accent-soft: ${palette.primary_soft};
        --ink: ${palette.ink};
        --ink-dim: ${palette.ink_dim};
        --font-heading: "${heading.family}", sans-serif;
        --font-body: "${body.family}", sans-serif;
      }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body {
        width: ${format.width}px;
        height: ${format.height}px;
        overflow: hidden;
        background: radial-gradient(120% 90% at 50% 12%, var(--ground-alt) 0%, var(--ground) 62%, #0d0718 100%);
      }
      #root {
        position: relative;
        width: 100%;
        height: 100%;
        overflow: hidden;
        color: var(--ink);
        font-family: var(--font-body);
      }
      .media {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      #scrim {
        position: absolute;
        inset: 0;
        background: linear-gradient(180deg, rgba(12,6,24,0.72) 0%, rgba(12,6,24,0.18) 42%, rgba(12,6,24,0.86) 100%);
      }
      #glow {
        position: absolute;
        width: 130%;
        height: 46%;
        left: -15%;
        top: 6%;
        background: radial-gradient(closest-side, ${palette.primary_light}33, transparent 70%);
        filter: blur(40px);
      }
      #title {
        position: absolute;
        left: 84px;
        right: 84px;
        top: 190px;
        font-family: var(--font-heading);
        font-weight: ${heading.weight};
        font-size: 96px;
        line-height: 1.04;
        letter-spacing: -0.02em;
        text-wrap: balance;
      }
      #rule {
        position: absolute;
        left: 88px;
        top: 168px;
        width: 148px;
        height: 12px;
        border-radius: 8px;
        background: var(--accent);
        box-shadow: 0 0 28px ${palette.primary}aa;
      }
      #caption-zone {
        position: absolute;
        left: 72px;
        right: 72px;
        bottom: 190px;
        min-height: 220px;
        display: flex;
        align-items: flex-end;
        justify-content: center;
      }
      .word {
        opacity: 0;
        position: absolute;
        bottom: 0;
        max-width: 100%;
        padding: 18px 30px;
        border-radius: 22px;
        background: rgba(10, 5, 20, 0.72);
        border: 1px solid rgba(255,255,255,0.12);
        font-family: var(--font-heading);
        font-weight: ${heading.bold_weight};
        font-size: 74px;
        line-height: 1.1;
        text-align: center;
        text-shadow: 0 4px 24px rgba(0,0,0,0.6);
      }
      .word::first-letter { text-transform: uppercase; }
    </style>
  </head>
  <body>
    <div
      id="root"
      data-composition-id="main"
      data-start="0"
      data-duration="${duration.toFixed(3)}"
      data-width="${format.width}"
      data-height="${format.height}"
      data-fps="${format.fps}"
    >
      ${clipTags}
      <div id="scrim"></div>
      <div id="glow"></div>
      <div id="rule"></div>
      <h1 id="title">${escapeHtml(title)}</h1>
      <div id="caption-zone">
      ${wordTags}
      </div>
      <audio id="voice" src="${mediaUrl(scene.audio)}" data-start="0" data-duration="${duration.toFixed(3)}" data-timeline-role="narration"></audio>
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
      tl.fromTo("#title", { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }, 0);
      tl.fromTo("#rule", { scaleX: 0 }, { scaleX: 1, duration: 0.5, ease: "power2.out", transformOrigin: "left center" }, 0.1);
      ${wordTweens}
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
`;
}

function render(scene, output) {
  const work = join(dirname(output), '.board-project');
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  writeFileSync(join(work, 'index.html'), buildHtml(scene));

  const result = spawnSync(
    process.execPath,
    [
      join(HYPERFRAMES, 'bin', 'hyperframes.mjs'),
      'render',
      work,
      '--output',
      output,
      '--format',
      'mp4',
      '--fps',
      String(scene.format.fps),
      '--resolution',
      'portrait',
      '--quiet',
      '--no-wait'
    ],
    { cwd: ROOT, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 }
  );

  if (result.error) throw result.error;
  if (result.status !== 0 || !existsSync(output)) {
    const detail = String(result.stderr ?? '')
      .trim()
      .split('\n')
      .slice(-4)
      .join(' | ');
    throw new Error(`HyperFrames falló (exit ${result.status}): ${detail}`);
  }
  rmSync(work, { recursive: true, force: true });
}

const args = parse(process.argv.slice(2));
if (args.version) {
  process.stdout.write(`${version()}\n`);
  process.exit(0);
}
if (!args.input || !args.output) {
  process.stderr.write('uso: render.mjs --input <escena.json> --output <video.mp4> | --version\n');
  process.exit(2);
}

const scene = JSON.parse(readFileSync(args.input, 'utf8'));
render(scene, resolve(args.output));
process.stdout.write(`board: ${resolve(args.output)}\n`);
