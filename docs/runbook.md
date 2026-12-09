# Runbook — rmind-studio

Operación del estudio de video. Documentación en español; comandos y campos en inglés.

## 1. Prerrequisitos (T1)

| Componente | Requisito | Cómo se comprueba |
|---|---|---|
| Node.js | ≥ 20 (probado con v24.11.1) | `node -v` |
| Python | **3.12 limpio**, por-usuario (probado con 3.12.10) | `py -3.12 -V` |
| ffmpeg / ffprobe | en `PATH`, con `libx264`/`libx265` y filtro `ebur128` | `ffmpeg -version`, `ffmpeg -filters` |
| Modelos | whisper `tiny` (faster-whisper) y Kokoro-82M ONNX | `npm run studio -- verify:env` |
| Backup externo | `backup_root` de `config/storage.json` existente y escribible | `verify:env` |

> Esta máquina tenía Python 3.14 y 3.11 con `importlib._abc` corrupto. **No se reparan**:
> el estudio usa un Python 3.12 instalado aparte y aislado en `.venv` (RNF-8).

### 1.1 Instalación reproduccible

```powershell
# 1. Python 3.12 por-usuario (sin admin). Idempotente: se omite si ya existe.
winget install --id Python.Python.3.12 --scope user --silent

# 2. venv + dependencias Python + modelos + directorios + backup_root
npm run setup

# 3. Gate de entorno (offline, ≤ 120 s, una línea PASS por chequeo)
npm run studio -- verify:env
```

`npm run setup` es idempotente: detecta el 3.12 ya instalado, salta el `pip install` si el
fingerprint de `requirements.txt` y los imports no cambiaron, y salta la descarga de modelos
si `audio/models/whisper/` y `audio/models/kokoro/` ya están completos.

Intérprete del venv (Windows): `.venv\Scripts\python.exe`.

### 1.2 Dependencias Python pineadas

`requirements.txt`: `skia-python` (motor *film*), `numpy`, `pillow` y `faster-whisper`
(alineación forzada). Todas con rueda `cp312-win_amd64` / `abi3`. La voz local usa
`kokoro-onnx==0.6.1`, que reutiliza `onnxruntime` sin arrastrar `torch`.

### 1.5 Síntesis de voz local (Kokoro, $0)

El eslabón `kokoro-local` sintetiza offline con `scripts/kokoro_synth.py` (invocado por
`src/voice/adapters/kokoro.mjs`). No abre red ni gasta crédito: `commercial_use = yes`,
`license_class = free-any`, costo 0.

- Modelo: `audio/models/kokoro/onnx/model*.onnx` (Kokoro-82M) y voces `audio/models/kokoro/voices/*.bin`.
- `kokoro-onnx` carga las voces desde un `voices.npz`; el script lo deriva de los `.bin`
  (layout `(510, 1, 256)`) en la primera ejecución y lo cachea en `audio/models/kokoro/voices.npz`.
- Salida WAV 24 kHz; la etapa valida duración > 0 y RMS/pico > 0 antes de aceptar el audio.
- Caché por eslabón en `audio/cache/<provider>/<sha256>.{wav,json}` (N-6); un acierto se
  registra como `provider = cache` con `provider_origin` heredado y no llama a ningún proveedor.

### 1.6 Timings locales (faster-whisper)

`stage timings` alinea `voice/audio.wav` con el texto exacto de los beats usando
`scripts/align_whisper.py` (faster-whisper `tiny`, `word_timestamps`, `initial_prompt` con el
guion). Sin red ni proveedor de timings. Emite `words.json` (lista `{word, start, end}` a 3
decimales) y `words.meta.json` con `audio_sha256`/`script_sha256`; si ambos hashes coinciden se
reutiliza el artefacto sin re-alinear, y un guion o audio distinto lo invalida (`timings-stale`).
El WAV se decodifica con `wave`+`numpy` (no `av`) y se remuestrea a 16 kHz.

### 1.7 Banco de recursos (ingesta, licencias y `frame_hash`)

`bank/index.json` (versionado) guarda solo metadata; la media se copia a `clips/` o
`assets/fonts/` (gitignored, con backup externo). `bank/history.jsonl` registra cada uso de
`frame_hash` a nivel de canal: `{clip_id, frame_hash, piece, used_at}`.

```bash
node src/cli.mjs stage bank --add <ruta> --kind <images|objects|motion|audio|fonts|refs> \
  --license <generated|public-domain|cc-by|cc-by-sa|cc0|licensed-library|owned> \
  [--credit ...] [--source-url ...] [--provenance ...] [--ai-generated] [--contains-real-person] \
  [--license-file ...] [--url ...] [--tags a,b] --piece <NNN-slug>
node src/cli.mjs stage bank --verify
```

- **Licencias (N-2)**: enum cerrado; `credit` solo obligatorio en `cc-by`, `cc-by-sa` y
  `licensed-library`. `fonts` exige `--license-file`; `refs` exige `--url` y `--credit`.
- **Provenance**: todo recurso guarda `ai_generated` y `contains_real_person`; `generated`
  exige además un detalle (tool/date/prompt_hash/note/source). `ai_generated &&
  contains_real_person` → `real-person-generated`; `contains_real_person` solo con `owned` o
  `licensed-library` y con `source`.
- **Duplicados**: el alta calcula `sha256` del contenido; si ya existe, rechaza con
  `duplicate-content` sin copiar ni registrar.
- **`frame_hash` (N-8)**: huella determinista de la tupla normalizada
  `[crop(x,y,w,h), scale, pos_x, pos_y, rotation, motion_type, motion_duration, grade]`.
  Redondeos: geometría a 4 decimales, `rotation`/`motion_duration` a 1. Se serializa como JSON
  compacto en ese orden y se aplica SHA-256. **No depende de los bytes del archivo**: el frame de
  referencia es el encuadre declarado, así que re-exportar/re-codificar un clip no evade
  `frame-duplicate`; un encuadre distinto produce otra huella y sí entra.
- **Reciclado (N-7)**: `recycledPercent = round1(segundos_visuales_reusados / duración * 100)`;
  solo cuentan `images|objects|motion` con `times_used_channel > 0` antes de la pieza; audio,
  fuentes y refs se excluyen. Se bloquea por encima de 30,0 % (`recycled-over-limit`).
- **Aporte (RF-68)**: `countNewClips` cuenta recursos con `added_by_piece = pieza`; menos de 2 →
  `new-clips-insufficient`.
- **Fixtures**: los de `tests/fixtures/assets/` se generan con ffmpeg (`testsrc`, `color`,
  `sine`) y se registran como `owned`; no se descarga media.

### 1.3 Modelos cacheados (fuera de git)

| Modelo | Destino | Origen |
|---|---|---|
| whisper `tiny` | `audio/models/whisper/` | `faster_whisper.utils.download_model("tiny")` |
| Kokoro-82M ONNX | `audio/models/kokoro/` | `onnx-community/Kokoro-82M-v1.0-ONNX` (pesos `onnx/model_quantized.onnx` + voces `voices/*.bin`) |

Ambos directorios están en `.gitignore` y se respaldan a `backup_root` (RF-86, RNF-13).

### 1.4 Backup externo

`config/storage.json` declara `"backup_root": "D:/revelaciones-backups/rmind-studio"`.
`setup` y `verify:env` escriben y releen un archivo de prueba para demostrar que la carpeta
existe y es escribible. El estudio no escribe fuera de su árbol ni de `backup_root` (RF-8).

## 2. Secretos

Solo en `.env.local` (ignorado). `.env.example` lista **nombres**, nunca valores:
`ELEVENLABS_API_KEY`, `FISH_API_KEY`. Ninguna clave es obligatoria para el camino Kokoro
(RF-78); los proveedores de pago son opcionales.

## 3. Decisiones de configuración registradas

- **Voz de marca Kokoro**: `em_alex` (se configura en `config/voices.json` en T4). No se
  descarga una voz distinta en T1; el snapshot incluye todas las voces del modelo.
- **Presupuesto**: 0 USD/mes por defecto (`config/budget.json` se crea en T2). Sin override,
  cualquier ruta con costo > 0 se bloquea con `cost-not-confirmed` (RF-40).
- **`cinematic-skill`** (MIT) se vendoriza en `vendor/cinematic-skill/` con su LICENSE y el
  commit pinnado se anota aquí en T7. El estudio no lo versiona como dependencia externa.

## 4. Verificación de entorno

`npm run studio -- verify:env` ejecuta, offline y sin tocar la app:

1. `node` — versión ≥ 20.
2. `python-venv` — `.venv/Scripts/python.exe` = Python 3.12 con `import skia`.
3. `ffmpeg` / `ffprobe` — ejecutables en `PATH`.
4. `ebur128` — filtro de medición de loudness presente.
5. `aligner` — `import faster_whisper` en el venv.
6. `whisper-model` / `kokoro-model` — modelos cacheados.
7. `backup-root` — declarado, existente y escribible.

Cualquier fallo imprime `FAIL <chequeo> — <motivo>` y devuelve código ≠ 0 (RF-78).

## 5. Incidencias típicas

- **`python-venv` falla**: `.venv` no existe o no es 3.12. Ejecuta `npm run setup`; si el
  intérprete base desapareció, reinstala con el comando de winget de §1.1.
- **`ffmpeg` no encontrado**: instala ffmpeg y asegúrate de que `ffmpeg.exe`/`ffprobe.exe`
  estén en `PATH`.
- **`backup-root` falla**: crea la unidad/carpeta de `backup_root` o corrige la ruta en
  `config/storage.json`; debe ser escribible.
- **Descarga de modelos interrumpida**: repite `npm run setup`; las descargas son
  reanudables/idempotentes sobre `audio/models/`.

## 6. Fuera de esta fase

Alta de piezas, investigación, voz, render, gate, sidecars y `smoke:engines` se habilitan en
las tareas T2–T9 del plan. Producir o publicar un video de canal queda fuera de la spec.
