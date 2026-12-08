# Plan 001 — Fábrica de video (`rmind-studio`)

Estado: aprobado por el usuario (2026-12-07)
Spec: `./spec.md` (revisión 5, congelada; 86 RF, 21 RNF, N-1…N-11)
Alcance: **solo infraestructura**. Producir o publicar un video de canal queda fuera.
Repo destino: `F:\escritorio\revelaciones-mentales\rmind-app\rmind-studio` (hermano de `Rmind`, git propio).
Entorno objetivo: Windows 10/11 (win32), con espacios y acentos en las rutas.

---

## 1. Arquitectura y árbol del repositorio

Un repo, un CLI (`studio`), dos motores intercambiables y un banco de recursos global. El estudio **nunca importa código de la app**: la identidad se copia a mano a `config/identity.json` (RF-10).

```text
rmind-studio/
├─ README.md                  # qué es, cómo se opera, enlaces a docs/ y specs/
├─ AGENTS.md                  # reglas del repo (RF-7)
├─ MEMORY.md                  # memoria del estudio (RF-7)
├─ docs/
│  ├─ constitution.md         # principios del estudio (RF-7)
│  └─ runbook.md              # operación: alta de pieza, voz, backup, incidencias
├─ .opencode/
│  ├─ project.vars.md         # PROJECT_NAME/TEST_CMD/LINT_CMD/SPEC_MODE/MAX_TASKS/UI_CHECK (RF-7)
│  ├─ skills/studio/SKILL.md  # procedimiento del agente productor
│  └─ agent/producer.md       # subagente que opera el CLI
├─ specs/001-fabrica-video/   # spec.md, plan.md, tasks.md (movidos desde el staging)
├─ package.json               # scripts "studio", "test", "lint", "setup"
├─ requirements.txt           # dependencias Python 3.12 (film + alineador), pineadas
├─ .gitignore                 # clips/, audio/, out/, .venv/, assets/, .env.local
├─ .env.example               # NOMBRES de variables, sin valores
├─ config/
│  ├─ identity.json           # snapshot manual de N-1 (61 tokens + tipografía + formato)
│  ├─ storage.json            # { "backup_root": "<ruta externa>" }
│  ├─ voices.json             # voz de marca + un eslabón por proveedor (N-3)
│  ├─ budget.json             # cap mensual (0 por defecto) + overrides registrados (RF-40)
│  └─ engines.json            # entrypoint y `--version` de board y film (RF-78)
├─ src/                       # CLI y lógica (JavaScript ESM, sin build)
│  ├─ cli.mjs                 # dispatch, códigos de salida, uso (RF-5, RF-6)
│  ├─ commands/               # new, stage, status, verify-env, verify-fixtures, smoke-engines
│  ├─ core/                   # paths, fs-guard, errors, json, usage, secrets
│  ├─ pieces/                 # slug, layout, lifecycle, artifacts
│  ├─ identity/               # validate, apply
│  ├─ research/               # sources, links
│  ├─ script/                 # claims, beats, approval
│  ├─ voice/                  # chain, cache, normalize, license, adapters/{elevenlabs,fish,kokoro}
│  ├─ budget/                 # ledger, gate
│  ├─ audio/                  # align, words, loudness
│  ├─ render/                 # engines, inputs, board, film, verify
│  ├─ bank/                   # ingest, index, license, provenance, frame-hash, history, recycled, contribution
│  ├─ gate/                   # checklist, voice-license, attestation, publish
│  ├─ storage/                # backup
│  ├─ verify/                 # env, fixtures
│  └─ smoke/                  # material de prueba y orquestación
├─ engines/
│  ├─ board/                  # HyperFrames: composición + render.mjs + dependencias Node
│  └─ film/                   # adaptador render.py sobre vendor/cinematic-skill/ (MIT)
├─ tests/                     # node --test (unit + integración ligera)
├─ fixtures/                  # 14 casos de N-11 + material de apoyo
├─ bank/
│  ├─ index.json              # índice del banco (metadata versionada; la media no)
│  └─ history.jsonl           # histórico de canal de `frame_hash` (N-8)
├─ projects/<NNN-slug>/       # una pieza (RF-15)
├─ clips/   [gitignored]      # media visual (video/imagen)
├─ audio/   [gitignored]      # voz, caché, música/SFX, modelos
├─ out/     [gitignored]      # renders y smoke
├─ assets/  [gitignored]      # binarios del banco: fuentes .ttf, imágenes base
└─ .venv/   [gitignored]      # Python 3.12 aislado (film + alineador)
```

`clips/`, `audio/`, `out/`, `assets/` y `.venv/` viven **dentro** del árbol pero **ignorados** por git (RF-86); su contenido se respalda a `backup_root`. La media nunca entra a git (RNF-13).

### Árbol de una pieza

```text
projects/001-mi-tema/
├─ brief.md            # frontmatter YAML: topic, engine, engine_reason, engine_decision_*,
│                      # variation_note, hook_provenance, target_duration, voice_mode
├─ research.md         # frontmatter: sources[]; cuerpo libre
├─ script.md           # frontmatter: claims[]; cuerpo con beats delimitados
├─ beats.md            # beats derivados de script.md (texto exacto, duración, orden)
├─ approval.json       # { beats_sha256, approved_by, approved_at }
├─ attestation.json    # casillas 1, 3, 4 y 6 (RF-32, N-9)
├─ words.json          # timings: [{ word, start, end }] con 3 decimales (RF-45…RF-48)
├─ voice/
│  ├─ voice.log        # JSONL: una línea por síntesis (RF-38)
│  └─ audio.wav        # voz reunida de la pieza
├─ board/ | film/      # input del motor elegido (composición/parámetros + usos del banco)
├─ out/<render-id>/    # video.mp4, render.json, cues.json (gitignored)
├─ gate.json           # resultado del gate (RF-75); se escribe aunque bloquee
├─ publish.md          # placeholder al crear; contenido SOLO tras el gate (RF-76)
└─ subtitles.srt       # sidecar, SOLO tras el gate (RF-73)
```

Nota de conciliación RF-15/RF-76: `new` crea `publish.md` con una sola línea `Estado: pendiente de gate`; la emisión real del sidecar (título, descripción, hashtags, créditos, aviso de IA) solo ocurre en `stage publish` con gate aprobado.

---

## 2. Dependencias y prerrequisitos

| Componente | Versión / origen | Uso | Cómo se comprueba |
|---|---|---|---|
| Python | **3.12 limpio** (python.org o `winget install Python.Python.3.12`) | venv de `film` y alineador | `verify:env` ejecuta `.venv/Scripts/python.exe -c "import sys; assert sys.version_info[:2]==(3,12)"` |
| venv | `py -3.12 -m venv .venv` | aislamiento (RNF-8) | `skia` importable dentro del venv |
| skia-python | rueda `cp312-win_amd64`, pineada | render `film` | `python -c "import skia"` |
| numpy, pillow | pineadas | `film` / imágenes | imports |
| faster-whisper | pineada (modelo `tiny` cacheado) | alineación forzada (RF-45) | import + modelo presente en `audio/models/whisper/` |
| ffmpeg / ffprobe | binario ya presente en la máquina | render, loudness, medición | `ffmpeg -version` y `ebur128` disponible |
| Node.js | ≥ 20 (ya presente) | CLI y motor `board` | `node --version` |
| HyperFrames | dependencia Node pineada en `engines/board` | motor `board` | entrypoint responde a `--version` |
| kokoro-js (ONNX) | dependencia Node pineada | voz Kokoro local (RF-82) | modelo en `audio/models/kokoro/` |
| cinematic-skill | vendorizado en `vendor/cinematic-skill/` (MIT) | motor `film` | adaptador `engines/film/render.py --version` |

Orden de instalación (lo automatiza `npm run setup`, idempotente):

1. Comprobar Node y ffmpeg.
2. Instalar Python 3.12 si falta; **nunca** usar 3.14/3.11 (roto en esta máquina).
3. Crear `.venv` y `pip install -r requirements.txt`.
4. `npm ci` (raíz) y `npm ci` en `engines/board`.
5. Descargar y cachear modelos (Kokoro ONNX y faster-whisper `tiny`) en `audio/models/`, fuera de git.
6. Copiar fuentes y sus licencias OFL a `assets/fonts/`.
7. Leer `config/storage.json` y verificar `backup_root` escribible.

Secretos: solo en `.env.local` (ignorado). Ninguna clave es obligatoria para el camino Kokoro (RF-78); `.env.example` lista solo los nombres (`ELEVENLABS_API_KEY`, `FISH_API_KEY`).

---

## 3. Contrato del CLI (interfaz, sin implementación)

```text
studio new --topic "<texto>" [--engine board|film] [--engine-reason "<texto>"]
           [--target-duration <seg>] [--by <nombre>]
studio stage <research|script|beats|approve|voice|timings|bank|render|gate|publish>
             [--piece <NNN-slug>] [flags de la etapa]   # --piece obligatorio salvo en `bank --verify`
studio status [--piece <NNN-slug>] [--json]
studio verify:env
studio verify:fixtures [--case <caso>] [--json]
studio smoke:engines [--keep]
```

Flags por etapa relevantes:

| Etapa | Flags | Efecto |
|---|---|---|
| `research` | `--source-file <ruta>`, `--check-links`, `--offline` | importa fuentes; valida enlaces (RF-22) o marca `pendiente` (RF-24) |
| `script` | — | valida `claims[]` contra `research.md` (RF-31) |
| `beats` | — | deriva `beats.md` de `script.md` (RF-27) |
| `approve` | `--by <nombre>` | calcula `beats_sha256` y escribe `approval.json` (RF-28) |
| `voice` | `--voice-mode test\|production --by <nombre>` | resuelve la voz por la cadena de N-4 (RF-16, RF-35) |
| `timings` | — | alineación forzada local → `words.json` (RF-45) |
| `bank` | `--add <ruta> --kind <images\|objects\|motion\|audio\|fonts\|refs> --license <enum> [--credit ...] [--provenance ...] [--piece <id>]` · `--verify` | alta/validación del banco (RF-58…RF-63); `--piece` registra `added_by_piece` (RF-68) |
| `render` | `--engine board\|film` (solo si no está en `brief`) | render + verificación (RF-54) |
| `gate` | `--by <nombre>`, `--attestation <ruta>` | evalúa N-9 y escribe `gate.json` (RF-71…RF-75) |
| `publish` | `--by <nombre>` | emite sidecars solo con gate aprobado (RF-76, RF-77) |

Códigos de salida: 0 si la operación cumple; ≠ 0 si falla o falta un argumento (RF-5, RF-6). `status` devuelve 0 siempre que la consulta se ejecute, aunque haya etapas `blocked`/`failed` (RF-19).

Salida `status --json`:

```json
{
  "piece": "001-mi-tema",
  "voice_mode": "test",
  "cost": { "piece_usd": 0, "month_usd": 0 },
  "stages": [
    { "name": "research", "state": "ready", "reason": null, "artifact": "research.md" },
    { "name": "voice", "state": "blocked", "reason": "approval-stale", "artifact": "approval.json" }
  ]
}
```

Contrato externo (puente desde la app, RF-3): la skill `studio` y el subagente `studio-producer` de `Rmind/.opencode/` guardan la ruta absoluta del estudio y ejecutan **solo**:

```text
node "<STUDIO_ROOT>/src/cli.mjs" <subcomando> [...]
```

No leen archivos del estudio, no replican reglas, no añaden dependencias a la app. Aceptación: `studio status` desde la app devuelve 0.

---

## 4. Esquemas de datos

### 4.1 `config/identity.json`

```json
{
  "snapshot_at": "2026-12-07",
  "source_note": "Copia manual de Rmind/src/utils/COLORS.ts y TYPOGRAPHY.ts",
  "expected_token_count": 61,
  "tokens": { "BACKGROUND_COLOR": "#1F1235", "...": "...", "CTA_GRADIENT": { "colors": [], "locations": [], "direction": "" }, "STATE_BACKGROUNDS": {} },
  "typography": {
    "families": { "heading": { "family": "Jost", "weights": { "400": "Jost-Regular", "...": "" } }, "body": {}, "serif": {} },
    "variants": { "serif": { "family": "serif", "weight": 600, "boldWeight": 700 }, "headingL": {}, "heading": {}, "subtitle": {}, "body": {}, "bodyS": {} },
    "weight_modifiers": { "bold": 600, "extrabold": 700 }
  },
  "format": { "aspect": "9:16", "width": 1080, "height": 1920 }
}
```

`tokens` tiene exactamente 61 claves: 59 constantes simples + `CTA_GRADIENT` + `STATE_BACKGROUNDS` (RNF-18).

### 4.2 `config/storage.json`, `config/budget.json`, `config/engines.json`

```json
// storage.json
{ "backup_root": "D:/revelaciones-backups/rmind-studio" }

// budget.json
{ "monthly_cap_usd": 0,
  "overrides": [ { "scope": "month:2026-12", "override_by": "operador", "override_at": "2026-12-07T10:00:00Z", "override_cap_usd": 0 } ] }

// engines.json
{ "board": { "entry": ["node", "engines/board/render.mjs"], "version_args": ["--version"] },
  "film":  { "entry": [".venv/Scripts/python.exe", "engines/film/render.py"], "version_args": ["--version"] } }
```

`scope` de override: `month:YYYY-MM` o `piece:<NNN-slug>` (RF-40). Sin override vigente, `monthly_cap_usd = 0` bloquea todo gasto.

### 4.3 `config/voices.json`

```json
{
  "brand_voice": { "voice_id": "em_alex", "kind": "preset" },
  "providers": {
    "elevenlabs-paid": { "model": "eleven_multilingual_v2", "license_class": "commercial-ok", "commercial_use": "yes", "max_chars_per_request": 4500, "api_key_env": "ELEVENLABS_API_KEY" },
    "elevenlabs-free": { "model": "eleven_multilingual_v2", "license_class": "test-only", "commercial_use": "no", "max_chars_per_request": 4500, "api_key_env": "ELEVENLABS_API_KEY" },
    "fish-s3-pro": { "model": "s3-pro", "license_class": "commercial-ok", "commercial_use": "yes", "max_chars_per_request": 2000, "api_key_env": "FISH_API_KEY" },
    "fish-s3-pro-free": { "model": "s3-pro-free", "license_class": "free-any", "commercial_use": "unconfirmed",
                          "confirmed_commercial": false, "confirmed_at": null, "confirmed_by": null,
                          "max_chars_per_request": 2000, "api_key_env": "FISH_API_KEY" },
    "kokoro-local": { "model": "kokoro-82m", "license_class": "free-any", "commercial_use": "yes", "max_chars_per_request": null }
  }
}
```

`confirmed_commercial = true` + `confirmed_at` + `confirmed_by` habilita Fish `s3-pro-free` en `production` sin tocar código (RF-43, Dudas abiertas).

### 4.4 `bank/index.json` y `bank/history.jsonl`

`index.json` — un registro por recurso con RF-63: `id`, `kind` (`images|objects|motion|audio|fonts|refs`), `license`, `credit`, `provenance` (`ai_generated`, `contains_real_person`, `tool`, `date`, `prompt_hash`, `note`, `source`), `duration`, `tags`, `times_used_channel`, `first_used_at`, `added_by_piece`, `files[]`; además `license_file` para `fonts` y `url` para `refs` (RF-59).

`history.jsonl` — una línea por uso: `{ "clip_id", "frame_hash", "piece", "used_at" }` (N-8, RF-64). Es de **canal**, no de pieza.

### 4.5 `voice/voice.log` (JSONL)

```json
{ "at": "2026-12-07T10:00:00Z", "provider": "kokoro-local", "provider_origin": "kokoro-local",
  "model": "kokoro-82m", "mode": "production", "license_class": "free-any", "commercial_use": "yes",
  "voice_id": "em_alex", "cost": 0, "reason": null, "from_cache": false,
  "text_hash": "sha256…", "audio": "voice/audio.wav" }
```

En un acierto: `provider = "cache"`, `from_cache = true`, `provider_origin` = eslabón real y `cost = 0` (RF-38, RF-39).

### 4.6 `gate.json`

```json
{ "verdict": "approved | blocked", "checked_at": "…", "checked_by": "operador",
  "render_hash": "sha256…", "voice_log_ref": "voice/voice.log#3",
  "checks": { "1": { "ok": true, "data": {} }, "…": {}, "9": { "ok": true, "data": { "voice_mode": "production" } } },
  "reasons": [ { "code": "voice-mode-test", "detail": "…" } ] }
```

---

## 5. Diseño por componente

### A. Aislamiento, gobierno y CLI (RF-1…RF-8)

- **Repo hermano** con su propio `git init`, `AGENTS.md`, `MEMORY.md`, `docs/constitution.md`, `.opencode/project.vars.md` y specs propias (RF-1, RF-7).
- **Guardia de escritura** (`src/core/fs-guard.mjs`): toda escritura pasa por `assertWritable(ruta)`, que solo admite rutas bajo `STUDIO_ROOT` (`clips/`, `audio/`, `out/`, `assets/`, `projects/`, `bank/`, `fixtures/`, `config/`) o bajo `backup_root` (RF-8). Cualquier otra ruta aborta con código ≠ 0 (RF-4).
- **CLI** (`src/cli.mjs`): tabla estática de subcomandos; argumento desconocido o faltante → uso + código 2 (RF-6). Los `verify:*`/`smoke:engines` usan 0/1; `status` 0 salvo error de ejecución (RF-5).
- **Puente**: skill + subagente en `Rmind/.opencode/` que solo invocan el CLI por ruta absoluta (RF-3).

### B. Identidad (RF-9…RF-13)

- `identity/validate.mjs`: esquema (campos obligatorios), conteo de `tokens == expected_token_count`, 3 familias con sus pesos, variantes y modificadores (RF-10, RNF-18).
- `identity/apply.mjs`: inyecta tokens/tipografía en el input de ambos motores; formato 9:16 1080×1920 (RF-9).
- Variación (RF-12): `variation_note` obligatoria cuando la pieza varía tipografía o encuadre (vacía si no varía); el valor debe existir en `tokens`/tipografía de N-1 o ser un campo de la tupla N-8. Un valor fuera del conjunto → rechazo conservando el aprobado (RF-11).
- Un render guarda su identidad en `out/<id>/render.json`; nunca se re-renderiza por sí solo (RF-13, RNF-19).

### C. Pieza y ciclo de vida (RF-14…RF-19)

- `new`: valida `topic` y `--engine-reason`, calcula número (`max+1`) y slug kebab-case, rechaza slug existente (RF-14, RF-15).
- `brief.md` nace con `voice_mode = test` (RF-16).
- `lifecycle.mjs`: grafo de etapas `brief → research → script → beats → approve → voice → timings → render → gate → publish`; una etapa sin predecesora vigente devuelve `blocked` con la etapa y el motivo (RF-17, RF-18).
- `status`: por etapa `ready|missing|blocked|failed` + motivo + ruta; exit 0 (RF-19).

### D. Investigación (RF-20…RF-25)

- `sources.mjs`: parsea/escribe `research.md` (`id`, `url`, `title`, `consulted_at`, `link_status`, `checked_at`). `stage research` importa los estados declarados; `--check-links` los revalida por HTTP; `--offline` no consulta red.
- `links.mjs`: `checkLink(url, fetchImpl)` → `ok | rota | inalcanzable`; inyectable para pruebas (RF-22).
- Gate de investigación: ≥ 3 `ok` o `fuentes-insuficientes` (RF-21, RF-23). Sin red (`--offline`) → `pendiente` y gate bloqueado (RF-24). Solo HTTP/HEAD sin APIs de pago (RF-25).
- NotebookLM (RF-20): la obtención por navegador es un procedimiento del operador con Chrome DevTools MCP documentado en el runbook; el CLI consume la aportación manual en `research.md` y no automatiza el navegador.

### E. Guion, gancho y beats (RF-26…RF-32)

- `script.md` en frontmatter declara `claims[]`; el cuerpo usa encabezados `## Beat <n> · <seg>s` con el texto exacto debajo.
- `claims.mjs`: cada `{text, source_ids[]}` debe mapear a `id` existentes de `research.md`; entrada ausente/vacía/no referenciada → `claim-unreferenced` (RF-31).
- `beats.mjs`: extrae beats en orden; serialización canónica (LF, claves fijas, JSON compacto) para el hash (RF-27).
- `approval.mjs`: `approval.json` con `beats_sha256`, `approved_by`, `approved_at`; recomputa y compara antes de voz/render (RF-28, RF-29, RF-30).
- `hook_provenance`: `manual` habilita; `assisted` bloquea casilla 2 (RF-26).
- `attestation.mjs` normaliza `attestation.json` con `attested_by`, `attested_at`, `evidence_note` (RF-32).

### F. Voz, licencia, costo y caché (RF-33…RF-44)

Cadenas de N-4 exactas:

| Modo | Cadena |
|---|---|
| `production` | caché → `elevenlabs-paid` → `fish-s3-pro` → `fish-s3-pro-free` → `kokoro-local` |
| `test` | caché → `elevenlabs-free` → `fish-s3-pro-free` → `kokoro-local` → (`elevenlabs-paid`, `fish-s3-pro` solo con override de gasto) |

- `voice/normalize.mjs` + `voice/cache.mjs` implementan N-6 al pie: clave `sha256(provider + "\n" + normalized_text + "\n" + voice_id + "\n" + model)`; el sidecar JSON de la entrada conserva `license_class`, `commercial_use`, `provider_origin` y nunca se reutiliza entre eslabones.
- Adaptadores: `elevenlabs.mjs`, `fish.mjs` (header `model: s3-pro|s3-pro-free`, Bearer `FISH_API_KEY`), `kokoro.mjs` (ONNX local, 0 red).
- Troceo en frontera de frase según N-5 y reunión de timings en un único `words.json` (RF-44).
- `voice/voice.log` JSONL obligatorio por síntesis (RF-38); acierto de caché registrado como `provider=cache` (RF-39).
- Cada fallo se mapea a un motivo de N-4 y se continúa (RF-36); sin ningún audio válido, la pieza se detiene sin voz parcial ni render (RF-37).
- Bloqueos de publicación: `voice_mode = test` → `voice-mode-test` (RF-42); eslabón `no` → `voice-test-only-provider`; `unconfirmed` sin confirmación → `voice-license-unconfirmed` (RF-43).
- Presupuesto (`budget/gate.mjs`): `cost > 0` sin override vigente → `cost-not-confirmed` y registro del intento (RF-40, RF-84); `ledger.mjs` acumula por pieza y mes natural (UTC) para `status` (RF-83).

### G. Timings (RF-45…RF-49)

- `audio/align.mjs`: faster-whisper local alinea `voice/audio.wav` con el texto exacto de los beats (RF-45).
- `audio/words.mjs`: emite `words.json` con `word`, `start`, `end` a 3 decimales (RF-46) y valida cobertura total y orden; falta una palabra → `timings-incomplete` (RF-47).
- `words.json` es la única fuente de subtítulos y del chequeo de desfase (RF-48).
- Alineador ausente → `verify:env` falla y la etapa queda bloqueada (RF-49).

### H. Motores y render (RF-50…RF-57)

- **board** = HyperFrames (Node): `engines/board/` con composición HTML/CSS/GSAP alimentada por un `board/scene.json` generado desde beats, `words.json`, clips del banco e identidad.
- **film** = `cinematic-skill` (Python + Skia, MIT) vendorizado en `vendor/cinematic-skill/`; `engines/film/render.py` es el adaptador que expone `--version` y `--input/--output`.
- `render/inputs.mjs`: resuelve `clip_id` del banco y su tupla de encuadre; `clip_id` inexistente o bloqueado detiene antes de renderizar (RF-56, RF-57).
- `render/verify.mjs`: mide con `ffprobe`/`ffmpeg` duración (±150 ms de `target_duration`), 1080×1920, audio, −16 LUFS voz / −14 LUFS mezcla / ≤ −1 dBTP y desfase de cues vs `words.json` (RF-54, RNF-4, RNF-21). Un fallo deja el render como fallido y sin sidecars (RF-55).
- Mezcla de dos buses: voz normalizada a −16 LUFS; ganancia de mezcla (+2 LU) hasta −14 LUFS en el archivo entregado; ambos valores quedan en `render.json`. Sin música (diferida), la mezcla es la voz con esa ganancia.
- Subtítulos incrustados en el MP4 (quemados por palabra desde `words.json`); el sidecar `.srt` es adicional y solo se emite tras el gate. El desfase se mide cue a cue contra `words.json` (N-10).
- `engine` y `engine_reason` obligatorios (RF-51); motor no operativo = bloqueo sin cambio automático (RF-52); ambos motores producen la misma salida observable (RF-53).

### I. Banco de recursos (RF-58…RF-70)

- `bank/ingest.mjs`: alta con `license` del enum N-2, `credit` cuando la fila lo exige, `license_file` para fuentes y `url`/`credit` para refs (RF-59); `provenance` con `ai_generated` y `contains_real_person` (RF-60); recurso sin licencia admitida se rechaza sin entrar al banco (RF-61); crédito no mostrable → rechazo (RF-62).
- `provenance.mjs`: `ai_generated && contains_real_person` → `real-person-generated` en ingesta y gate; `contains_real_person` solo con `owned` o `licensed-library` con fuente (RF-70).
- `frame-hash.mjs`: tupla N-8 normalizada → `sha256` compacto; `history.mjs` registra por uso en el canal y bloquea duplicados antes de renderizar nombrando el uso previo (RF-64, RF-65).
- `recycled.mjs`: numerador = segundos visuales con `times_used_channel > 0` antes de la pieza; denominador = duración; 1 decimal; > 30,0 % → `recycled-over-limit` con el valor (RF-66, RF-67); música/SFX y tipografías/refs excluidos (RF-69).
- `contribution.mjs`: cuenta recursos con `added_by_piece = pieza`; < 2 → publicación bloqueada (RF-68).

### J. Gate y sidecars (RF-71…RF-77)

- `checklist.mjs` evalúa las 9 casillas de N-9 (RF-71) y bloquea con casilla + dato faltante (RF-72).
- El gate cruza `voice/voice.log` con el eslabón de origen (casilla 8) y `voice_mode` (casilla 9), y re-evalúa banco/fuentes/licencias (RF-43, RF-74).
- Escribe `gate.json` con fecha, responsable, veredicto, `render_hash` y referencia a la línea de `voice.log` (RF-75).
- `publish.mjs`: `publish.md` (título, descripción con fuentes, hashtags, atribución obligatoria, aviso de IA) y `subtitles.srt`; solo con gate aprobado y render aprobado; sin gate o sin aprobación → no emite (RF-73, RF-76, RF-77). Nunca publica ni retoca el render.

### K. Verificación y operación (RF-78…RF-86)

- `verify:env` (`verify/env.mjs`): siete bloques — venv 3.12 + Skia; ffmpeg; alineador; motores (`--version`); `identity.json` (conteo 61); `backup_root` declarado/existente/escribible; binarios versionados = 0. Offline, ≤ 120 s, PASS/FAIL por chequeo, exit ≠ 0 ante fallo (RF-78, RNF-2). Claves: cero obligatorias para Kokoro (RF-78).
- `verify:fixtures` (`verify/fixtures.mjs`): ejecuta los 14 casos de N-11 sobre validadores con contexto inyectado (sin red, sin crédito, sin tocar `projects/` reales), y exige el motivo esperado (RF-79, RNF-14).
- `smoke:engines`: pieza efímera en `out/smoke/<ts>/` con material `owned` y `provenance.ai_generated = false` (no entra al banco, no cuenta N-7/N-8/RF-68), voz Kokoro directa sin caché, 3 s por motor, verificación RF-54, 0 sidecars (RF-80, RF-81, RF-82, RNF-16).
- `budget/ledger.mjs`: costo por pieza y mes natural en USD, visible en `status` (RF-83); bloqueo y registro de intentos (RF-84).
- `secrets.mjs` + `.gitignore`: `.env.local` fuera de git, sin secretos en logs/índices/sidecars (RF-85, RNF-5, RNF-12).
- `storage/backup.mjs`: copia de `clips/`, `audio/`, `out/`, `assets/` a `backup_root` al cerrar etapas que escriben media y tras cada render; idempotente (RF-86).

---

## 6. Algoritmos (pseudocódigo)

### 6.1 Resolución de voz (N-4, RF-35…RF-43, RF-84)

```text
function resolveVoice(piece, text, voice):
  chain = CHAINS[piece.voice_mode]
  for link in chain:
    key = sha256(link.provider + "\n" + normalize(text) + "\n" + voice.id + "\n" + link.model)
    entry = cache.lookup(link.provider, key)
    if entry:
      if mode == production and entry.commercial_use != "yes":
        logSkip(link, motiveFor(entry)); continue
      return { audio: entry.audio, provider: "cache", origin: entry.provider_origin,
               license: entry.license_class, commercial: entry.commercial_use, cost: 0 }
    if link.cost > 0 and not budget.allows(link.cost, piece):
      logSkip(link, "cost-not-confirmed"); continue
    if mode == production and link.commercial_use != "yes":
      if link.commercial_use == "unconfirmed" and not link.confirmed_commercial:
        logSkip(link, "unconfirmed-license"); continue
      if link.commercial_use == "no": continue        # no pertenece a la cadena
    try:
      audio = link.synth(text, voice, limit = link.max_chars_per_request)
      cache.store(link, key, audio, meta)
      appendVoiceLog(link, mode, cost, reason = null, from_cache = false)
      return audio
    catch e:
      logSkip(link, mapError(e))                      # no-credit | rate-limit | network-error |
                                                      # unsupported-voice | provider-error
      continue
  raise NoValidVoice                                  # RF-37: sin voz parcial ni render
```

### 6.2 Gate (N-9, RF-71…RF-75)

```text
function evaluateGate(piece, render):
  reasons = []
  if piece.voice_mode != "production": reasons += "voice-mode-test"      # casilla 9
  voice = last(voiceLog(piece))
  if voice.commercial_use != "yes":
    reasons += (voice.commercial_use == "no" ? "voice-test-only-provider"
                                             : "voice-license-unconfirmed")
  for casilla in 1..9: if not casillaOk(casilla): reasons += casilla
  if recycled(piece) > 30.0: reasons += "recycled-over-limit"
  if newClips(piece) < 2:    reasons += "new-clips-insufficient"
  write gate.json { verdict: reasons.empty ? "approved" : "blocked", checks, reasons,
                    render_hash, voice_log_ref }
  return verdict
```

`new-clips-insufficient` es solo la etiqueta del mensaje de RF-68; los motivos **normados** son los de N-4 (saltos) y N-11 (fixtures).

### 6.3 `frame_hash` y reciclado (N-7, N-8)

```text
function frameHash(use):
  tuple = [round4(crop), round4(scale), round4(pos_x), round4(pos_y),
           round1(rotation), motion_type, round1(motion_duration), grade]
  return sha256(compactJson(tuple))

function recycledPercent(piece):
  numer = sum(clips.visual.filter(c => c.times_used_channel_before > 0).duration)
  denom = pieceDuration(piece)
  return round1(numer / denom * 100)     # bloqueo si > 30.0
```

### 6.4 Aprobación de beats (RF-28…RF-30)

```text
function approve(piece, by):
  beats = parseBeats(piece.beats.md)                 # orden, texto exacto, target_duration
  hash  = sha256(canonicalJson(beats))               # LF, claves fijas, sin espacios
  write approval.json { beats_sha256: hash, approved_by: by, approved_at: now }
function requireApproval(piece):
  if sha256(canonicalJson(parseBeats(piece.beats.md))) != approval.beats_sha256:
    block("approval-stale")
```

### 6.5 Presupuesto (RF-40, RF-83, RF-84)

```text
function allows(cost, piece):
  if cost <= 0: return true
  o = overrideFor(piece, utcMonth())                 # piece:<id> o month:YYYY-MM
  if o and o.override_cap_usd >= spentMonth(piece.month) + cost: return true
  recordAttempt(piece, "cost-not-confirmed", cost)
  return false
```

---

## 7. Mapa RF → componente

| Bloque | RF | Archivos / módulos |
|---|---|---|
| Aislamiento y gobierno | RF-1, RF-2, RF-4, RF-7 | `README.md`, `AGENTS.md`, `MEMORY.md`, `docs/constitution.md`, `.opencode/project.vars.md`, `src/core/fs-guard.mjs` |
| CLI y puente | RF-3, RF-5, RF-6 | `src/cli.mjs`, `src/commands/*`, `src/core/usage.mjs`, `Rmind/.opencode/skills/studio/SKILL.md`, `Rmind/.opencode/agent/studio-producer.md` |
| Escritura y storage | RF-8, RF-86 | `src/core/paths.mjs`, `src/storage/backup.mjs`, `.gitignore` |
| Identidad | RF-9, RF-10, RF-11, RF-12, RF-13 | `config/identity.json`, `src/identity/validate.mjs`, `src/identity/apply.mjs`, `src/render/*` |
| Pieza y estado | RF-14, RF-15, RF-16, RF-17, RF-18, RF-19 | `src/commands/new.mjs`, `src/commands/status.mjs`, `src/pieces/{slug,layout,lifecycle,artifacts}.mjs` |
| Investigación | RF-20, RF-21, RF-22, RF-23, RF-24, RF-25 | `src/research/{sources,links}.mjs` |
| Guion, beats y aprobación | RF-26, RF-27, RF-28, RF-29, RF-30, RF-31 | `src/script/{claims,beats,approval}.mjs` |
| Atestación | RF-32 | `src/gate/attestation.mjs` |
| Voz: cadena y licencia | RF-33, RF-34, RF-35, RF-36, RF-37, RF-41, RF-42, RF-43 | `config/voices.json`, `src/voice/{chain,license}.mjs`, `src/voice/adapters/*` |
| Voz: log, caché y troceo | RF-38, RF-39, RF-44 | `src/voice/{cache,normalize}.mjs` |
| Presupuesto y costo | RF-40, RF-83, RF-84 | `config/budget.json`, `src/budget/{ledger,gate}.mjs`, `src/commands/status.mjs` |
| Timings | RF-45, RF-46, RF-47, RF-48, RF-49 | `src/audio/{align,words}.mjs`, `src/verify/env.mjs` |
| Motores y render | RF-50, RF-51, RF-52, RF-53, RF-54, RF-55 | `src/render/{engines,board,film,verify}.mjs`, `engines/board/`, `engines/film/`, `config/engines.json` |
| Insumos por `clip_id` | RF-56, RF-57 | `src/render/inputs.mjs` |
| Banco: ingesta y licencias | RF-58, RF-59, RF-60, RF-61, RF-62, RF-63 | `src/bank/{ingest,index,license,provenance}.mjs`, `bank/index.json` |
| Banco: encuadre, reciclado, aporte | RF-64, RF-65, RF-66, RF-67, RF-68, RF-69, RF-70 | `src/bank/{frame-hash,history,recycled,contribution}.mjs`, `bank/history.jsonl` |
| Gate y publicación | RF-71, RF-72, RF-73, RF-74, RF-75, RF-76, RF-77 | `src/gate/{checklist,voice-license,publish}.mjs` |
| Verificación | RF-78, RF-79 | `src/commands/verify-env.mjs`, `src/commands/verify-fixtures.mjs`, `src/verify/{env,fixtures}.mjs`, `fixtures/*` |
| Smoke | RF-80, RF-81, RF-82 | `src/commands/smoke-engines.mjs`, `src/smoke/*` |
| Secretos | RF-85 | `src/core/secrets.mjs`, `.env.example`, `.gitignore` |

Cobertura: RF-1…RF-86 aparecen todos al menos una vez.

---

## 8. Funciones puras testeables

| Función | Módulo | RF |
|---|---|---|
| `normalizeText(text)` / `cacheKey(...)` | `voice/normalize.mjs`, `voice/cache.mjs` | RF-39, N-6 |
| `motiveFor(entry)` / `mapError(e)` | `voice/chain.mjs` | RF-35, RF-36, RF-43 |
| `allows(cost, override)` | `budget/gate.mjs` | RF-40, RF-84 |
| `validateClaims(script, research)` | `script/claims.mjs` | RF-31 |
| `parseBeats` / `beatsHash` / `approvalValid` | `script/{beats,approval}.mjs` | RF-27…RF-30 |
| `validateLicense(asset)` / `validateProvenance(asset)` | `bank/{license,provenance}.mjs` | RF-59…RF-62, RF-70 |
| `frameHash(tuple)` | `bank/frame-hash.mjs` | RF-64, RF-65, N-8 |
| `recycledPercent(clips, duration)` | `bank/recycled.mjs` | RF-66, RF-67, RF-69, N-7 |
| `countNewClips(index, piece)` | `bank/contribution.mjs` | RF-68 |
| `evaluateChecklist(piece, ctx)` | `gate/checklist.mjs` | RF-42, RF-43, RF-71, RF-72, RF-75 |
| `coverage(words, beats)` | `audio/words.mjs` | RF-45, RF-46, RF-47 |
| `verifyRenderMeta(meta)` | `render/verify.mjs` | RF-54, RF-55, RNF-21 |
| `validateIdentity(identity)` | `identity/validate.mjs` | RF-10, RF-11, RF-12, RNF-18 |
| `slugify(topic)` / `assertUniqueSlug` | `pieces/slug.mjs` | RF-14 |
| `stageState(graph, piece)` | `pieces/lifecycle.mjs` | RF-17, RF-18, RF-19 |
| `makeSrt(words)` | `gate/publish.mjs` | RF-48, RF-73 |

---

## 9. Estrategia de verificación

`project.vars.md` del estudio (lo crea T2):

```text
PROJECT_NAME: "rmind-studio"
TEST_CMD: "npm test"          # node --test tests/
LINT_CMD: "npm run lint"      # node scripts/lint.mjs
SPEC_MODE: "spec-anchored"
MAX_TASKS: "10"
UI_CHECK: "none"
```

- **Unitarias** (`node --test`, 0 dependencias): funciones puras de §8, con `fetch`/adaptadores inyectados. Cubren toda la lógica que no necesita disco ni red.
- **Integración real**: `studio verify:env`, `verify:fixtures` y `smoke:engines` sobre el árbol real. Son las pruebas honestas de infraestructura: fallan si el entorno, los validadores o los motores no están.
- **No regresión de la app**: `npx tsc --noEmit` en `Rmind/` y `git status` sin cambios fuera de `.opencode/` (RNF-1, RNF-9).

| RF / RNF | Prueba |
|---|---|
| RF-5, RF-6, RF-14, RF-19 | `tests/unit/cli.test.mjs`, `tests/unit/pieces.test.mjs` |
| RF-9…RF-13, RNF-18 | `tests/unit/identity.test.mjs` + `verify:env` |
| RF-17, RF-18, RF-19 | `tests/unit/lifecycle.test.mjs` |
| RF-20…RF-25 | `tests/unit/research.test.mjs` (fetch inyectado) + fixture `source-broken` |
| RF-26…RF-32 | `tests/unit/script.test.mjs` + fixtures `claim-unreferenced`, `beats-unapproved` |
| RF-33…RF-44 | `tests/unit/voice.test.mjs`, `tests/unit/cache.test.mjs`, `tests/unit/budget.test.mjs` + integración Kokoro |
| RF-45…RF-49 | `tests/unit/timings.test.mjs` + fixture `timings-incomplete` |
| RF-50…RF-55 | `tests/unit/render-verify.test.mjs`, `tests/unit/engines.test.mjs` + `smoke:engines` |
| RF-56, RF-57 | `tests/unit/render-inputs.test.mjs` |
| RF-58…RF-63, RF-70 | `tests/unit/bank-license.test.mjs` + fixtures `asset-*`, `generated-no-provenance`, `real-person-generated` |
| RF-64…RF-69 | `tests/unit/bank-history.test.mjs` + fixtures `frame-dup`, `recycled-over` |
| RF-71…RF-77 | `tests/unit/gate.test.mjs`, `tests/unit/publish.test.mjs` + fixtures `voice-*`, `voice-mode-test` |
| RF-78, RNF-2 | `verify:env` + `tests/unit/verify-env.test.mjs` (negativos: venv, ffmpeg, motor, backup, binarios) |
| RF-79, RNF-14 | `verify:fixtures` + `tests/unit/fixtures-runner.test.mjs` |
| RF-80…RF-82, RNF-16 | `smoke:engines` + `ffprobe` sobre los 2 MP4 |
| RF-83, RF-84 | `tests/unit/budget.test.mjs` + `status --json` |
| RF-85, RF-86, RNF-5, RNF-12, RNF-13 | `git grep` de claves, `git ls-files`, `verify:env` (backup + binarios) |
| RNF-1, RNF-9 | `npx tsc --noEmit` en `Rmind/` + `git status` |
| RNF-3, RNF-8, RNF-11, RNF-15, RNF-17, RNF-19, RNF-20, RNF-21 | cubiertos por las filas anteriores: banco (T6), entorno (T1), gate (T8) y render/smoke (T7) |

**Qué NO vale como verde**:

- Un `echo ok`, un `exit 0` sin aserciones o un script que solo imprime.
- Un fixture que “pasa” porque el proceso revienta: hay que comparar el **motivo** esperado de N-11, no solo el código.
- Un smoke que se salta un motor o “valida” sin `ffprobe` (resolución, duración, audio, loudness).
- Un `verify:fixtures` que toca `projects/` reales o usa red/crédito.
- Un test unitario con el adaptador real sustituido por un `return true`.
- Un backup verificado por “existe la carpeta”: debe escribir y releer un archivo de prueba.

---

## 10. Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| Python roto en la máquina (3.14/3.11 sin `importlib._abc`) | instalar **3.12 limpio**, fijar `.venv/Scripts/python.exe`; `verify:env` comprueba `3.12` y `import skia` |
| Rueda `skia-python` no disponible para cp312-win_amd64 | pinear versión con rueda publicada; comprobar en T1 antes de escribir el adaptador |
| `cinematic-skill` sin entrypoint CLI estable | adaptador propio `engines/film/render.py` (`--version`, `--input`, `--output`); conservar LICENSE/NOTICE MIT |
| HyperFrames joven o con API cambiante | versión pineada + envoltorio `engines/board/render.mjs` que aísla la API |
| Modelos (Kokoro/whisper) pesados o no descargados | caché en `audio/models/` (gitignored, respaldada); setup idempotente; smoke falla “por entorno” sin consumir crédito |
| Rutas con espacios/acentos (`F:\escritorio\...`) | `spawn` con array de argumentos y rutas absolutas, nunca shell interpolado; fixture con ruta acentuada |
| Media fuera de control y repo inflado | `.gitignore` + `git ls-files` en `verify:env` + backup externo |
| Ruido en la medición de loudness | leer el resumen `ebur128` de ffmpeg y comparar con tolerancias de N-10 |
| Fish `s3-pro-free` sin TOS confirmado | `production` lo salta (`unconfirmed-license`); camino de aceptación es Kokoro (RNF-20) |
| Hash de beats frágil (CRLF, orden de claves) | serialización canónica LF con claves fijas; test de ida/vuelta |
| Gasto accidental | presupuesto 0 por defecto, override registrado, registro de intentos, `status` muestra el acumulado |
| Fuga de secretos | `.env.local` ignorado, `.env.example` solo nombres, `git grep` de claves como gate |

---

## 11. Decisiones (con alternativa descartada)

| Decisión | Alternativa descartada | Motivo |
|---|---|---|
| CLI en Node ESM, sin build | CLI en Python | Node ya es obligatorio (motor `board`, HyperFrames); el CLI lanza Python solo para `film`/alineador |
| Test runner nativo `node --test` | vitest/jest | 0 dependencias; suficiente para funciones puras |
| `LINT_CMD` = `node scripts/lint.mjs` (sintaxis + JSON) | añadir TypeScript/ESLint | evita toolchain extra; el gate real son `verify:*` y `smoke:engines` |
| Kokoro con `kokoro-js` (ONNX, Node) | `kokoro-onnx`/`kokoro` en Python (torch) | mantiene la voz en un runtime; sin torch |
| Caché en `audio/cache/` + sidecar JSON | SQLite | legible, respaldable, diff-able; el volumen es bajo |
| Histórico de `frame_hash` en `bank/history.jsonl` | base de datos | texto versionado, auditable |
| Subtítulos en `.srt` | `.vtt` | aceptado por las tres plataformas |
| Override de presupuesto en `config/budget.json` | nuevo subcomando `studio budget` | RF-5 fija seis subcomandos; editar config es decisión explícita del operador |
| Backup automático al cerrar etapas de media | comando manual de backup | RF-5 no admite un séptimo subcomando |
| `publish.md` placeholder al crear la pieza | crearlo solo tras el gate | RF-15 exige el artefacto; RF-76 exige contenido solo tras el gate |
| Dos buses de audio (voz −16, mezcla −14) | normalizar solo el archivo final | permite medir ambos objetivos de N-10 sin contradicción |

---

## 12. Fuera de alcance

Lo de la spec (producir/publicar video de canal, voz concreta y clonación, música/SFX concretos, scheduler y publicación automática, naming de series, analítica, multi-idioma, cuentas multiusuario, git remoto/LFS, cambios en la app más allá del puente). Además, este plan no decide el contenido editorial de las piezas ni crea piezas reales más allá de fixtures y smoke.

---

## 13. Decisiones resueltas (2026-12-07)

1. **`backup_root`** = `D:/revelaciones-backups/rmind-studio` (unidad D por espacio libre). T1 usa esa ruta en `config/storage.json` y `verify:env` la exige declarada, existente y escribible.
2. **Voz Kokoro de marca** = `em_alex` (voz masculina, tono sobrio). T4 fija `brand_voice.voice_id = "em_alex"` en `config/voices.json`; cambiarla sigue siendo solo configuración.
3. **`cinematic-skill`** = vendorizado en `vendor/cinematic-skill/` con su `LICENSE` (no submódulo); el commit de origen se fija en `docs/runbook.md`. T7 copia el vendor y deja `engines/film/render.py` como adaptador.

