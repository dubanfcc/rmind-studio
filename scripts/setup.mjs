import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PATHS } from '../src/core/paths.mjs';
import { isKokoroModelReady, isWhisperModelReady } from '../src/core/models.mjs';

const PYTHON_VERSION_PROBE = 'import sys; print("%d.%d" % sys.version_info[:2])';
const KOKORO_REPO = 'onnx-community/Kokoro-82M-v1.0-ONNX';

function log(message) {
  process.stdout.write(`[setup] ${message}\n`);
}

function firstLine(text) {
  return String(text ?? '').split(/\r?\n/).find((line) => line.trim() !== '')?.trim() ?? '';
}

function run(cmd, args, options = {}) {
  return spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 60_000, ...options });
}

function mustRun(label, cmd, args, options = {}) {
  const result = run(cmd, args, options);
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  if (result.status !== 0) {
    const output = firstLine(result.stderr) || firstLine(result.stdout);
    throw new Error(`${label} falló (exit ${result.status})${output ? `: ${output}` : ''}`);
  }
  return result;
}

function pythonIs312(cmd, prefix = []) {
  const result = run(cmd, [...prefix, '-c', PYTHON_VERSION_PROBE]);
  return result.status === 0 && firstLine(result.stdout) === '3.12';
}

function findBasePython312() {
  const candidates = [
    { cmd: 'py', prefix: ['-3.12'] },
    { cmd: join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Python', 'Python312', 'python.exe'), prefix: [] },
    { cmd: 'C:\\Python312\\python.exe', prefix: [] }
  ];
  for (const candidate of candidates) {
    if (candidate.cmd.startsWith('C:\\') && !existsSync(candidate.cmd)) continue;
    if (pythonIs312(candidate.cmd, candidate.prefix)) return candidate;
  }
  return null;
}

function tryWingetInstall() {
  log('Python 3.12 no está disponible; intentando instalarlo con winget (per-usuario)...');
  const result = run(
    'winget',
    [
      'install',
      '--id',
      'Python.Python.3.12',
      '--scope',
      'user',
      '--silent',
      '--accept-package-agreements',
      '--accept-source-agreements',
      '--disable-interactivity'
    ],
    { timeout: 15 * 60_000, stdio: 'inherit' }
  );
  return result.status === 0;
}

function ensureNode() {
  const major = Number(process.versions.node.split('.')[0]);
  if (Number.isNaN(major) || major < 20) {
    throw new Error(`Node ${process.versions.node} no soportado; se requiere >= 20.`);
  }
  log(`Node ${process.versions.node} OK`);
}

function ensureBinary(name) {
  const result = run(name, ['-version']);
  if (result.error || result.status !== 0) {
    throw new Error(`${name} no está en PATH; instálalo antes de continuar.`);
  }
  log(`${name} OK (${firstLine(result.stdout)})`);
}

function ensureVenv() {
  if (existsSync(PATHS.venvPython) && pythonIs312(PATHS.venvPython)) {
    log('.venv ya existe con Python 3.12');
    return;
  }

  let base = findBasePython312();
  if (!base) {
    tryWingetInstall();
    base = findBasePython312();
  }
  if (!base) {
    throw new Error(
      'No hay Python 3.12 disponible. Instálalo con: winget install --id Python.Python.3.12 --scope user'
    );
  }

  if (existsSync(PATHS.venv)) {
    log('.venv existente no es Python 3.12; se recrea');
    rmSync(PATHS.venv, { recursive: true, force: true });
  }
  log('creando .venv con Python 3.12');
  mustRun('creación del venv', base.cmd, [...base.prefix, '-m', 'venv', PATHS.venv]);

  if (!pythonIs312(PATHS.venvPython)) {
    throw new Error('El .venv recién creado no reporta Python 3.12.');
  }
  log(`.venv listo en ${PATHS.venvPython}`);
}

function ensurePythonDependencies() {
  const requirements = readFileSync(PATHS.requirements, 'utf8');
  const digest = createHash('sha256').update(requirements).digest('hex');
  const marker = join(PATHS.venv, '.rmind-requirements.sha256');

  const imports = run(PATHS.venvPython, ['-c', 'import skia, numpy, PIL, faster_whisper']);
  const importsOk = imports.status === 0;
  const markerOk = existsSync(marker) && readFileSync(marker, 'utf8').trim() === digest;

  if (importsOk && markerOk) {
    log('dependencias Python ya instaladas (fingerprint sin cambios)');
    return;
  }

  log('instalando dependencias Python con pip...');
  mustRun(
    'pip install',
    PATHS.venvPython,
    ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', '-r', PATHS.requirements],
    { stdio: 'inherit', timeout: undefined, env: { ...process.env, PIP_DISABLE_PIP_VERSION_CHECK: '1' } }
  );
  mustRun('imports Python', PATHS.venvPython, ['-c', 'import skia, numpy, PIL, faster_whisper']);
  writeFileSync(marker, `${digest}\n`);
  log('dependencias Python instaladas');
}

function ensureDirectories() {
  const dirs = [
    PATHS.clips,
    PATHS.audio,
    PATHS.audioCache,
    PATHS.audioVoice,
    PATHS.audioModels,
    PATHS.modelsKokoro,
    PATHS.modelsWhisper,
    PATHS.out,
    PATHS.assets,
    PATHS.assetsFonts,
    PATHS.projects,
    PATHS.bank,
    PATHS.fixtures,
    PATHS.vendor
  ];
  for (const dir of dirs) mkdirSync(dir, { recursive: true });
  log('directorios del árbol listos');
}

function ensureWhisperModel() {
  if (isWhisperModelReady()) {
    log('modelo whisper tiny ya cacheado');
    return;
  }
  log('descargando modelo faster-whisper tiny (~75 MB)...');
  mustRun(
    'descarga del modelo whisper',
    PATHS.venvPython,
    [
      '-c',
      'import sys\nfrom faster_whisper.utils import download_model\ndownload_model("tiny", output_dir=sys.argv[1])',
      PATHS.modelsWhisper
    ],
    { stdio: 'inherit', timeout: undefined }
  );
  if (!isWhisperModelReady()) {
    throw new Error('El modelo whisper tiny no quedó completo en audio/models/whisper.');
  }
}

function ensureKokoroModel() {
  if (isKokoroModelReady()) {
    log('modelo Kokoro ya cacheado');
    return;
  }
  log('descargando modelo Kokoro-82M ONNX (~120 MB)...');
  const script = [
    'import sys',
    'from huggingface_hub import snapshot_download',
    'snapshot_download(',
    `    repo_id="${KOKORO_REPO}",`,
    '    local_dir=sys.argv[1],',
    '    allow_patterns=["config.json", "tokenizer.json", "tokenizer_config.json", "README.md", "onnx/model_quantized.onnx", "voices/*.bin"],',
    ')'
  ].join('\n');
  mustRun('descarga del modelo Kokoro', PATHS.venvPython, ['-c', script, PATHS.modelsKokoro], {
    stdio: 'inherit',
    timeout: undefined
  });
  if (!isKokoroModelReady()) {
    throw new Error('El modelo Kokoro no quedó completo en audio/models/kokoro.');
  }
}

function ensureBackupRoot() {
  const raw = JSON.parse(readFileSync(PATHS.storageConfig, 'utf8'));
  const backupRoot = raw.backup_root;
  if (typeof backupRoot !== 'string' || backupRoot.trim() === '') {
    throw new Error('config/storage.json debe declarar backup_root.');
  }
  mkdirSync(backupRoot, { recursive: true });
  const probe = join(backupRoot, `.setup-probe-${process.pid}.tmp`);
  try {
    writeFileSync(probe, String(Date.now()));
    const back = readFileSync(probe, 'utf8');
    if (!back) throw new Error('no se pudo releer el archivo de prueba');
  } finally {
    if (existsSync(probe)) unlinkSync(probe);
  }
  log(`backup_root escribible: ${backupRoot}`);
}

function main() {
  log(`raíz del estudio: ${PATHS.root}`);
  ensureNode();
  ensureBinary('ffmpeg');
  ensureBinary('ffprobe');
  ensureVenv();
  ensurePythonDependencies();
  ensureDirectories();
  ensureWhisperModel();
  ensureKokoroModel();
  ensureBackupRoot();
  log('entorno listo. Siguiente paso: npm run studio -- verify:env');
  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  process.stderr.write(`[setup] ERROR: ${error?.message ?? error}\n`);
  process.exitCode = 1;
}
