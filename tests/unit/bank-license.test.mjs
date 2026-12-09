import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creditRequired, validateLicense } from '../../src/bank/license.mjs';
import { ingestClip } from '../../src/bank/ingest.mjs';
import { readIndex, verifyIndex } from '../../src/bank/index.mjs';

const ASSETS = fileURLToPath(new URL('../fixtures/assets/', import.meta.url));
const CLIP_01 = join(ASSETS, 'clip-01.mp4');
const CLIP_02 = join(ASSETS, 'clip-02.mp4');
const IMAGE_01 = join(ASSETS, 'clip-03.png');
const FONT_01 = join(ASSETS, 'font-01.ttf');
const FONT_LICENSE = join(ASSETS, 'font-01.OFL.txt');

function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'studio-bank-'));
  return {
    root,
    indexPath: join(root, 'bank', 'index.json'),
    clipsDir: join(root, 'clips'),
    assetsDir: join(root, 'assets')
  };
}

function add(dir, filePath, options = {}) {
  return ingestClip({
    filePath,
    kind: 'motion',
    license: 'owned',
    piece: '001-prueba-de-calibracion',
    indexPath: dir.indexPath,
    clipsDir: dir.clipsDir,
    assetsDir: dir.assetsDir,
    rootDir: dir.root,
    ...options
  });
}

test('license: enum cerrado de N-2 (RF-59)', () => {
  assert.equal(validateLicense('fair-use').reason, 'license-invalid');
  assert.equal(validateLicense('').reason, 'license-invalid');
  assert.equal(validateLicense(undefined).reason, 'license-invalid');
  assert.equal(validateLicense('owned').ok, true);
  assert.equal(creditRequired('cc-by'), true);
  assert.equal(creditRequired('cc-by-sa'), true);
  assert.equal(creditRequired('licensed-library'), true);
  assert.equal(creditRequired('cc0'), false);
  assert.equal(creditRequired('owned'), false);
});

test('alta owned: entrada completa con provenance, duración, tags y pieza', () => {
  const dir = workspace();
  try {
    const entry = add(dir, CLIP_01, { tags: 'fondo, atardecer', duration: 2 });
    assert.equal(entry.id.startsWith('motion-'), true);
    assert.equal(entry.kind, 'motion');
    assert.equal(entry.license, 'owned');
    assert.equal(entry.credit, null);
    assert.deepEqual(entry.provenance.ai_generated, false);
    assert.deepEqual(entry.provenance.contains_real_person, false);
    assert.equal(entry.duration, 2);
    assert.deepEqual(entry.tags, ['fondo', 'atardecer']);
    assert.equal(entry.times_used_channel, 0);
    assert.equal(entry.first_used_at, null);
    assert.equal(entry.added_by_piece, '001-prueba-de-calibracion');
    assert.equal(entry.files.length, 1);
    assert.equal(existsSync(join(dir.root, entry.files[0])), true);
    assert.equal(entry.sha256.length, 64);
  } finally {
    rmSync(dir.root, { recursive: true, force: true });
  }
});

test('duración real por ffprobe y duplicado por contenido (RF-61)', () => {
  const dir = workspace();
  try {
    const entry = add(dir, CLIP_02);
    assert.ok(entry.duration > 1.4 && entry.duration < 1.6, `duración ${entry.duration}`);

    assert.throws(
      () => add(dir, CLIP_02),
      (error) => error.code === 'duplicate-content'
    );
    const index = readIndex(dir.indexPath);
    assert.equal(index.clips.length, 1);
  } finally {
    rmSync(dir.root, { recursive: true, force: true });
  }
});

test('generated exige provenance y bloquea persona real generada (RF-60/RF-70)', () => {
  const dir = workspace();
  try {
    assert.throws(
      () => add(dir, CLIP_01, { license: 'generated' }),
      (error) => error.code === 'provenance-missing'
    );
    assert.equal(readIndex(dir.indexPath).clips.length, 0);

    const ok = add(dir, CLIP_01, {
      license: 'generated',
      provenance: { tool: 'fixture-ffmpeg', date: '2026-12-08' }
    });
    assert.equal(ok.provenance.ai_generated, false);

    assert.throws(
      () =>
        add(dir, CLIP_02, {
          license: 'generated',
          provenance: { tool: 'x', ai_generated: true, contains_real_person: true }
        }),
      (error) => error.code === 'real-person-generated'
    );
  } finally {
    rmSync(dir.root, { recursive: true, force: true });
  }
});

test('contains_real_person: solo owned/licensed-library con fuente (RF-70)', () => {
  const dir = workspace();
  try {
    assert.throws(
      () => add(dir, CLIP_01, { license: 'cc0', provenance: { contains_real_person: true } }),
      (error) => error.code === 'real-person-license'
    );
    assert.throws(
      () => add(dir, CLIP_01, { license: 'owned', provenance: { contains_real_person: true } }),
      (error) => error.code === 'real-person-source-missing'
    );
    const ok = add(dir, CLIP_01, {
      license: 'owned',
      provenance: { contains_real_person: true, source: 'rodaje propio' }
    });
    assert.equal(ok.provenance.contains_real_person, true);
    assert.equal(ok.provenance.source, 'rodaje propio');
  } finally {
    rmSync(dir.root, { recursive: true, force: true });
  }
});

test('credit obligatorio solo en las filas de N-2 (RF-59/RF-62)', () => {
  const dir = workspace();
  try {
    assert.throws(
      () => add(dir, CLIP_01, { license: 'cc-by' }),
      (error) => error.code === 'credit-missing'
    );
    const ok = add(dir, CLIP_01, { license: 'cc-by', credit: 'Autor de prueba / CC-BY 4.0' });
    assert.equal(ok.credit, 'Autor de prueba / CC-BY 4.0');
  } finally {
    rmSync(dir.root, { recursive: true, force: true });
  }
});

test('fonts exigen archivo de licencia (RF-59)', () => {
  const dir = workspace();
  try {
    assert.throws(
      () => add(dir, FONT_01, { kind: 'fonts' }),
      (error) => error.code === 'license-file-missing'
    );
    const entry = add(dir, FONT_01, { kind: 'fonts', licenseFile: FONT_LICENSE });
    assert.equal(entry.kind, 'fonts');
    assert.match(entry.license_file, /licenses\/.*\.license\.txt$/);
    assert.equal(existsSync(join(dir.root, entry.license_file)), true);
  } finally {
    rmSync(dir.root, { recursive: true, force: true });
  }
});

test('refs exigen url y credit del autor (RF-59)', () => {
  const dir = workspace();
  try {
    assert.throws(
      () => add(dir, undefined, { kind: 'refs', license: 'cc0' }),
      (error) => error.code === 'ref-url-missing'
    );
    assert.throws(
      () => add(dir, undefined, { kind: 'refs', license: 'cc0', url: 'https://example.org/mood' }),
      (error) => error.code === 'credit-missing'
    );
    const entry = add(dir, undefined, {
      kind: 'refs',
      license: 'cc0',
      url: 'https://example.org/mood',
      credit: 'Autor de referencia'
    });
    assert.equal(entry.kind, 'refs');
    assert.equal(entry.url, 'https://example.org/mood');
    assert.deepEqual(entry.files, []);
  } finally {
    rmSync(dir.root, { recursive: true, force: true });
  }
});

test('--verify: índice válido pasa y una entrada sin license lo rompe (RF-59)', () => {
  const dir = workspace();
  try {
    add(dir, CLIP_01);
    add(dir, IMAGE_01, { kind: 'images', duration: 0 });
    const index = readIndex(dir.indexPath);
    assert.equal(verifyIndex(index).ok, true);

    const broken = JSON.parse(readFileSync(dir.indexPath, 'utf8'));
    delete broken.clips[0].license;
    const result = verifyIndex(broken);
    assert.equal(result.ok, false);
    assert.equal(result.errors[0].reason, 'license-invalid');
  } finally {
    rmSync(dir.root, { recursive: true, force: true });
  }
});

test('índice escribible en ruta anidada (bank/)', () => {
  const dir = workspace();
  try {
    add(dir, CLIP_01);
    assert.equal(existsSync(dir.indexPath), true);
    assert.equal(existsSync(dirname(dir.indexPath)), true);
  } finally {
    rmSync(dir.root, { recursive: true, force: true });
  }
});
