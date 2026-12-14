import { accessSync, constants, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PATHS } from '../core/paths.mjs';
import { isKokoroModelReady, isWhisperModelReady } from '../core/models.mjs';

const PY_VERSION_PROBE =
  'import sys; assert sys.version_info[:2]==(3,12), sys.version; import skia; print(sys.version.split()[0])';

function run(cmd, args, options = {}) {
  return spawnSync(cmd, args, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 60_000,
    ...options
  });
}

function firstLine(text) {
  return String(text ?? '').split(/\r?\n/).find((line) => line.trim() !== '')?.trim() ?? '';
}

function detailOf(result) {
  return firstLine(result.stderr) || firstLine(result.stdout) || `exit ${result.status ?? 'sin ejecutar'}`;
}

function readBackupRoot() {
  if (!existsSync(PATHS.storageConfig)) {
    throw new Error(`falta ${PATHS.storageConfig}`);
  }
  const raw = JSON.parse(readFileSync(PATHS.storageConfig, 'utf8'));
  if (typeof raw.backup_root !== 'string' || raw.backup_root.trim() === '') {
    throw new Error('config/storage.json no declara backup_root');
  }
  return raw.backup_root;
}

/** Chequeos de entorno de T1. T9 añadirá identidad, motores y binarios versionados. */
export function buildChecks() {
  return [
    {
      name: 'node',
      run() {
        const major = Number(process.versions.node.split('.')[0]);
        if (Number.isNaN(major) || major < 20) {
          return { ok: false, detail: `Node ${process.versions.node} (se requiere >= 20)` };
        }
        return { ok: true, detail: `Node ${process.versions.node}` };
      }
    },
    {
      name: 'python-venv',
      run() {
        if (!existsSync(PATHS.venvPython)) {
          return {
            ok: false,
            detail: `no existe ${relative(PATHS.root, PATHS.venvPython)} (ejecuta npm run setup)`
          };
        }
        const result = run(PATHS.venvPython, ['-c', PY_VERSION_PROBE]);
        if (result.status !== 0) {
          return { ok: false, detail: `Python 3.12 + skia no disponibles: ${detailOf(result)}` };
        }
        return { ok: true, detail: `Python ${firstLine(result.stdout)} + skia` };
      }
    },
    {
      name: 'ffmpeg',
      run() {
        const result = run('ffmpeg', ['-version']);
        if (result.error) return { ok: false, detail: `ffmpeg no ejecutable: ${result.error.message}` };
        if (result.status !== 0) return { ok: false, detail: detailOf(result) };
        return { ok: true, detail: firstLine(result.stdout) };
      }
    },
    {
      name: 'ffprobe',
      run() {
        const result = run('ffprobe', ['-version']);
        if (result.error) return { ok: false, detail: `ffprobe no ejecutable: ${result.error.message}` };
        if (result.status !== 0) return { ok: false, detail: detailOf(result) };
        return { ok: true, detail: firstLine(result.stdout) };
      }
    },
    {
      name: 'ebur128',
      run() {
        const result = run('ffmpeg', ['-hide_banner', '-filters']);
        if (result.error) return { ok: false, detail: `ffmpeg no ejecutable: ${result.error.message}` };
        if (result.status !== 0) return { ok: false, detail: detailOf(result) };
        if (!/ebur128/i.test(result.stdout)) return { ok: false, detail: 'filtro ebur128 ausente en ffmpeg' };
        return { ok: true, detail: 'filtro ebur128 disponible' };
      }
    },
    {
      name: 'aligner',
      run() {
        if (!existsSync(PATHS.venvPython)) {
          return { ok: false, detail: 'falta el venv: no se puede comprobar faster-whisper' };
        }
        const result = run(PATHS.venvPython, ['-c', 'import faster_whisper; print(faster_whisper.__version__)']);
        if (result.status !== 0) {
          return { ok: false, detail: `faster-whisper no importable: ${detailOf(result)}` };
        }
        return { ok: true, detail: `faster-whisper ${firstLine(result.stdout)}` };
      }
    },
    {
      name: 'whisper-model',
      run() {
        if (!isWhisperModelReady()) {
          return { ok: false, detail: `modelo whisper tiny ausente en ${PATHS.modelsWhisper}` };
        }
        return { ok: true, detail: 'modelo whisper tiny cacheado' };
      }
    },
    {
      name: 'kokoro-model',
      run() {
        if (!isKokoroModelReady()) {
          return { ok: false, detail: `modelo Kokoro ausente en ${PATHS.modelsKokoro}` };
        }
        return { ok: true, detail: 'modelo Kokoro ONNX cacheado' };
      }
    },
    {
      name: 'backup-root',
      run() {
        let backupRoot;
        try {
          backupRoot = readBackupRoot();
        } catch (error) {
          return { ok: false, detail: error.message };
        }
        try {
          mkdirSync(backupRoot, { recursive: true });
          accessSync(backupRoot, constants.W_OK);
        } catch (error) {
          return { ok: false, detail: `${backupRoot} no escribible: ${error.message}` };
        }
        const probe = join(backupRoot, `.verify-env-${process.pid}.tmp`);
        try {
          writeFileSync(probe, String(Date.now()));
          const back = readFileSync(probe, 'utf8');
          unlinkSync(probe);
          if (!back) return { ok: false, detail: `${backupRoot} no permite releer lo escrito` };
        } catch (error) {
          return { ok: false, detail: `${backupRoot} no escribible: ${error.message}` };
        }
        return { ok: true, detail: `backup_root escribible: ${backupRoot}` };
      }
    }
  ];
}

/**
 * Ejecuta todos los chequeos, imprime una línea PASS/FAIL por chequeo y
 * devuelve 0/1 (RF-78, RNF-2). No usa red.
 */
export function verifyEnv({ out = process.stdout } = {}) {
  const checks = buildChecks();
  const started = Date.now();
  let passed = 0;
  let failed = 0;

  for (const check of checks) {
    let result;
    try {
      result = check.run();
    } catch (error) {
      result = { ok: false, detail: error.message };
    }
    if (result.ok) {
      passed += 1;
      out.write(`PASS ${check.name} — ${result.detail}\n`);
    } else {
      failed += 1;
      out.write(`FAIL ${check.name} — ${result.detail}\n`);
    }
  }

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  out.write(`\nverify:env: ${passed}/${checks.length} OK, ${failed} fallido(s) en ${seconds} s\n`);
  return failed === 0 ? 0 : 1;
}
