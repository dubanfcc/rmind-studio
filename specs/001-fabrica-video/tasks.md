# Tareas 001 — Fábrica de video (`rmind-studio`)

Plan: `./plan.md` · Spec: `./spec.md` (revisión 5, congelada)
Todas las tareas se ejecutan desde la raíz de `rmind-studio/` (git propio). Los comandos de aceptación son de **PowerShell** (win32). `npm run studio -- …` equivale a `node src/cli.mjs …`.

Sin marcas `[visual]`: el estudio no tiene UI_CHECK; el smoke test es una prueba técnica, no una revisión de producto.

---

- [x] **T1. Entorno reproducible (Python 3.12 + venv + modelos + `verify:env` mínimo).**
  - Objetivo: dejar la máquina en estado `film` + alineador + Kokoro operativo, con un `verify:env` real que falle cuando falte algo.
  - Archivos: `package.json`, `requirements.txt`, `.gitignore`, `.env.example`, `scripts/setup.mjs`, `scripts/lint.mjs`, `src/cli.mjs` (solo `verify:env`), `src/verify/env.mjs`, `src/core/{paths,usage,errors}.mjs`, `config/storage.json`, `docs/runbook.md` (prerrequisitos).
  - RF: RF-4, RF-8, RF-49, RF-78 (chequeos de entorno), RF-86 · RNF-2, RNF-8.
  - Depende de: —.
  - Hecho cuando:
    1. `npm run setup` termina con código 0 y es idempotente al repetirlo.
    2. `.venv/Scripts/python.exe -c "import sys, skia, numpy, PIL, faster_whisper; assert sys.version_info[:2]==(3,12)"` → sin error.
    3. `ffmpeg -version` y `ffprobe -version` responden; `ffmpeg -hide_banner -filters | Select-String ebur128` encuentra el filtro.
    4. `Test-Path audio/models/kokoro`, `Test-Path audio/models/whisper` → `True` (modelos cacheados, fuera de git).
    5. `npm run studio -- verify:env` → código 0, una línea PASS por chequeo, tiempo ≤ 120 s.
    6. `Rename-Item .venv .venv.bak; npm run studio -- verify:env; "exit=$LASTEXITCODE"; Rename-Item .venv.bak .venv` → `exit` ≠ 0 y el mensaje nombra el chequeo `python-venv`.
    7. `npm run lint` → código 0.

- [x] **T2. Esqueleto del repo, gobierno, configs y CLI base (`new`/`stage`/`status`).**
  - Objetivo: repo hermano creado con reglas propias, identidad copiada y ciclo de vida de pieza con estados y códigos de salida.
  - Archivos: `README.md`, `AGENTS.md`, `MEMORY.md`, `docs/constitution.md`, `.opencode/project.vars.md`, `.opencode/skills/studio/SKILL.md`, `.opencode/agent/producer.md`, `specs/001-fabrica-video/*` (mover desde el staging), `config/identity.json`, `config/engines.json`, `config/voices.json`, `config/budget.json`, `src/commands/{new,stage,status}.mjs`, `src/pieces/{slug,layout,lifecycle,artifacts}.mjs`, `src/identity/validate.mjs`, `src/budget/ledger.mjs`.
  - RF: RF-1, RF-2, RF-5, RF-6, RF-7, RF-8, RF-9, RF-10, RF-11, RF-12, RF-13, RF-14, RF-15, RF-16, RF-17, RF-18, RF-19, RF-83 (costo en `status`) · RNF-10, RNF-18, RNF-19.
  - Depende de: T1.
  - Hecho cuando:
    1. `git status` dentro de `rmind-studio/` funciona (repo propio) y `npx tsc --noEmit` en `Rmind/` sigue en verde.
    2. `npm run studio -- new --topic "Prueba de calibración" --engine board --engine-reason "prueba técnica" --by "operador"` → crea `projects/001-prueba-de-calibracion/` con los 10 artefactos de RF-15.
    3. Repetir el mismo `new` → código ≠ 0 y mensaje de slug duplicado.
    4. `npm run studio -- status --piece 001-prueba-de-calibracion --json` → código 0 y `stages[].state ∈ {ready,missing,blocked,failed}` con `reason` y `artifact`.
    5. `npm run studio -- status --piece inexistente; "exit=$LASTEXITCODE"` → `exit` = 0 (consulta ejecutada) y etapa `missing`.
    6. `npm run studio -- volar; "exit=$LASTEXITCODE"` → `exit` ≠ 0 con el uso correcto.
    7. `npm test` → verde, incluyendo `identity.test.mjs` (61 tokens, 3 familias con todos sus pesos, formato 1080×1920) y el rechazo de una variación de tipografía/encuadre con valor fuera del conjunto de N-1/N-8 (RF-11, RF-12).

- [x] **T3. Investigación, guion, beats, aprobación y claims.**
  - Objetivo: pipeline textual completo con bloqueos por fuentes y por aprobación obsoleta.
  - Archivos: `src/research/{sources,links}.mjs`, `src/script/{claims,beats,approval}.mjs`, `src/gate/attestation.mjs`, fixtures de apoyo en `tests/fixtures/research/` y `tests/fixtures/script/`.
  - RF: RF-20, RF-21, RF-22, RF-23, RF-24, RF-25, RF-26, RF-27, RF-28, RF-29, RF-30, RF-31, RF-32.
  - Depende de: T2.
  - Hecho cuando:
    1. `npm run studio -- stage research --piece 001-prueba-de-calibracion --source-file tests/fixtures/research/sources-ok.md --offline` → fuentes `pendiente` y etapa `blocked` (RF-24).
    2. `npm run studio -- stage research --piece 001-prueba-de-calibracion --source-file tests/fixtures/research/sources-2ok-1rota.md` → bloqueo con motivo `fuentes-insuficientes` y el conteo de `ok`.
    3. `npm run studio -- stage script --piece 001-prueba-de-calibracion` con `claims` correctos → código 0; con un `source_ids` inexistente → código ≠ 0 motivo `claim-unreferenced`.
    4. `npm run studio -- stage beats --piece 001-prueba-de-calibracion` → `beats.md` con un beat por encabezado `## Beat n`, en orden y con duración.
    5. `npm run studio -- stage approve --piece 001-prueba-de-calibracion --by "operador"` → `approval.json` con `beats_sha256`; editar una línea de `beats.md` → `npm run studio -- status --piece 001-prueba-de-calibracion --json` muestra las etapas posteriores `blocked` con `approval-stale`; restaurar el texto y re-aprobar (`stage approve`) deja la pieza desbloqueada.
    6. `hook_provenance: assisted` → bloqueo de casilla 2 en el fixture de test.
    7. `npm test` verde (`research.test.mjs`, `script.test.mjs`).

- [ ] **T4. Cadena de voz, caché, `voice.log`, licencia y presupuesto (Kokoro punta a punta por $0).**
  - Objetivo: una pieza `production` obtiene voz publicable por Kokoro con 0 gasto, saltando los eslabones de pago y el no confirmado con sus motivos.
  - Archivos: `src/voice/{chain,cache,normalize,license}.mjs`, `src/voice/adapters/{elevenlabs,fish,kokoro}.mjs`, `src/budget/gate.mjs`, `src/commands/stage.mjs` (etapa `voice`), `src/commands/status.mjs` (costo).
  - RF: RF-33, RF-34, RF-35, RF-36, RF-37, RF-38, RF-39, RF-40, RF-41, RF-42, RF-43, RF-44, RF-83, RF-84 · RNF-6, RNF-7, RNF-17, RNF-20.
  - Depende de: T3.
  - Hecho cuando:
    1. `npm run studio -- stage voice --piece 001-prueba-de-calibracion --voice-mode production --by "operador"` → código 0 y `voice/audio.wav` generado por **kokoro-local**.
    2. `voice/voice.log` es JSONL con una línea que incluye `provider`, `provider_origin`, `model`, `mode`, `license_class`, `commercial_use`, `voice_id`, `cost`, `reason`, `from_cache`; el costo total es 0.
    3. El log contiene un salto `cost-not-confirmed` para `elevenlabs-paid` y para `fish-s3-pro`, y `unconfirmed-license` para `fish-s3-pro-free`, en ese orden (RF-35, N-4).
    4. Repetir la misma etapa (`npm run studio -- stage voice --piece … --voice-mode production --by "operador"`) produce una línea nueva con `provider=cache`, `from_cache=true`, `cost=0` y **0 llamadas de proveedor** (RNF-7).
    5. `npm run studio -- status --piece 001-prueba-de-calibracion --json` → `cost.piece_usd = 0`, `cost.month_usd = 0` y etapa `voice` `ready`.
    6. Con `config/budget.json` sin override, una ruta de costo > 0 se bloquea y deja registro de intento (`tests/unit/budget.test.mjs`).
    7. `node --test tests/unit/voice.test.mjs tests/unit/cache.test.mjs tests/unit/budget.test.mjs` verde: clave de caché por `provider` (N-6), `no` bloquea como `voice-test-only-provider`, `unconfirmed` sin confirmación como `voice-license-unconfirmed`, ElevenLabs free fuera de `production`, `kind=cloned` sin soporte → `unsupported-voice` sin sustituir la voz, y troceo por frase con un único `words.json` (RF-36, RF-41, RF-43, RF-44).

- [ ] **T5. Timings y subtítulos base (alineación forzada local + `words.json`).**
  - Objetivo: `words.json` único por pieza que cubre todos los beats en orden, y bloqueo si falta una palabra.
  - Archivos: `src/audio/{align,words}.mjs`, `src/commands/stage.mjs` (etapa `timings`), `src/gate/publish.mjs` (constructor de cues/SRT).
  - RF: RF-45, RF-46, RF-47, RF-48 · RNF-4 (desfase), RNF-21.
  - Depende de: T4.
  - Hecho cuando:
    1. `npm run studio -- stage timings --piece 001-prueba-de-calibracion` → código 0 y `words.json` con `word`, `start`, `end` a 3 decimales.
    2. `words.json` cubre todas las palabras de todos los beats en orden, sin faltantes ni sobrantes (se comprueba en `node --test tests/unit/timings.test.mjs`).
    3. `node --test tests/unit/timings.test.mjs` verde: `coverage()` acepta el `words.json` generado y rechaza con `timings-incomplete` una copia a la que le falta una palabra (RF-47).
    4. `npm run studio -- stage timings --piece 001-prueba-de-calibracion` repetido → mismo `words.json` (idempotente, sin duplicar palabras).

- [ ] **T6. Banco de recursos: ingesta, licencias, `provenance`, `frame_hash`, reciclado y aporte.**
  - Objetivo: banco único consultable por `id` con rechazos de licencia/provenance y cálculo de encuadre/reciclado listo para el render.
  - Archivos: `src/bank/{ingest,index,license,provenance,frame-hash,history,recycled,contribution}.mjs`, `bank/index.json`, `bank/history.jsonl`, `src/commands/stage.mjs` (etapa `bank`), fixtures de media propia en `tests/fixtures/assets/`.
  - RF: RF-58, RF-59, RF-60, RF-61, RF-62, RF-63, RF-64, RF-65, RF-66, RF-67, RF-68, RF-69, RF-70 · RNF-3, RNF-11.
  - Depende de: T2 (y T4/T5 no bloquean; se ejecuta tras T5 por orden).
  - Hecho cuando:
    1. `npm run studio -- stage bank --add tests/fixtures/assets/clip-01.mp4 --kind motion --license owned --piece 001-prueba-de-calibracion` → código 0 y entrada con `id`, `kind`, `license`, `credit`, `provenance`, `duration`, `tags`, `times_used_channel`, `first_used_at`, `added_by_piece`.
    2. Igual con `--license fair-use` → código ≠ 0 motivo `license-invalid` y sin alta.
    3. `--license generated` sin `--provenance` → `provenance-missing`; con `ai_generated=true` y `contains_real_person=true` → `real-person-generated`.
    4. `--kind fonts` sin archivo de licencia → rechazo; `--kind refs` sin `url`/`credit` → rechazo.
    5. `npm run studio -- stage bank --verify` → código 0 sobre un índice válido y ≠ 0 si una entrada pierde `license`.
    6. `node --test tests/unit/bank-license.test.mjs tests/unit/bank-history.test.mjs` verde: `frameHash` determinista (redondeos 4/1 y orden de la tupla N-8), `recycledPercent` = 31,0 → bloqueo, audio/tipografías excluidos, `countNewClips` < 2 → bloqueo, y `frame_hash` repetido para el mismo `clip_id` → `frame-duplicate`.
    7. Dos altas con `--piece 001-prueba-de-calibracion` quedan con `added_by_piece` y `countNewClips` devuelve 2 en `tests/unit/bank-history.test.mjs`.

- [ ] **T7. Motores board/film, verificación de render y `smoke:engines`.**
  - Objetivo: render real en ambos motores con la misma salida observable, medición RF-54 y smoke de 3 s con Kokoro sin crédito ni sidecars.
  - Archivos: `src/render/{engines,inputs,board,film,verify}.mjs`, `src/commands/{stage,smoke-engines}.mjs`, `src/smoke/*`, `engines/board/*`, `engines/film/*`, `vendor/cinematic-skill/*`, `src/identity/apply.mjs`, `src/audio/loudness.mjs`.
  - RF: RF-50, RF-51, RF-52, RF-53, RF-54, RF-55, RF-56, RF-57, RF-80, RF-81, RF-82 · RNF-4, RNF-16, RNF-19, RNF-21.
  - Depende de: T5, T6.
  - Hecho cuando:
    1. `npm run studio -- stage render --piece 001-prueba-de-calibracion --engine board` → código 0, `out/<render-id>/video.mp4` y `render.json` con identidad, motor, duración, loudness y desfase.
    2. `ffprobe -v error -show_entries stream=codec_name,width,height -show_entries format=duration -of json out/<render-id>/video.mp4` → `h264`, 1080×1920, audio presente y duración dentro de ±0,15 s de `target_duration`.
    3. `ffmpeg -hide_banner -i out/<render-id>/video.mp4 -af ebur128 -f null -` → mezcla −14 ± 1 LUFS; `render.json` registra la voz pre-mezcla a −16 ± 1 LUFS y pico ≤ −1 dBTP.
    4. `npm run studio -- stage render --piece 001-prueba-de-calibracion --engine film` → mismas comprobaciones que (2) y (3).
    5. Un `clip_id` inexistente en los insumos → código ≠ 0 y parada antes de renderizar (RF-57); motor no operativo (entrypoint sin `--version`) → bloqueo que nombra el motor (RF-52) en `node --test tests/unit/engines.test.mjs`.
    6. `npm run studio -- smoke:engines` → código 0, 2 MP4 de 3 s en `out/smoke/<ts>/`, ambos con las comprobaciones (2) y (3), voz de `kokoro-local` con `cost=0` y **cero** `publish.md`/`subtitles.srt` (RF-80, RF-81, RF-82).
    7. `node --test tests/unit/render-verify.test.mjs` verde: duración fuera de ±150 ms → render fallido; desfase > 150 ms → fallido (RF-54, RF-55, RNF-21); un render vigente conserva su identidad registrada aunque cambie el snapshot (RF-13, RNF-19).

- [ ] **T8. Gate de autenticidad (9 casillas) y sidecars.**
  - Objetivo: bloquear/publicar con las 9 casillas, el eslabón de voz y el render aprobado; sidecars solo tras aprobación.
  - Archivos: `src/gate/{checklist,voice-license,publish}.mjs`, `src/commands/stage.mjs` (etapas `gate` y `publish`), `src/gate/attestation.mjs` (completar casillas 1/3/4/6), `tests/fixtures/golden/`.
  - RF: RF-42, RF-43, RF-71, RF-72, RF-73, RF-74, RF-75, RF-76, RF-77 · RNF-15, RNF-17, RNF-20.
  - Depende de: T4, T7.
  - Hecho cuando:
    1. `npm run studio -- stage research --piece 001-prueba-de-calibracion --source-file tests/fixtures/research/sources-ok.md` → 3 fuentes `ok` (desbloquea la investigación). Con `attestation.json` completo (casillas 1, 3, 4, 6), 2 clips nuevos y render aprobado: `npm run studio -- stage gate --piece 001-prueba-de-calibracion --by "operador" --attestation attestation.json` → `gate.json` con `verdict: approved`, 9 `checks` y `voice_log_ref`.
    2. `npm run studio -- stage publish --piece 001-prueba-de-calibracion --by "operador"` → `publish.md` con título, descripción con fuentes, hashtags, créditos obligatorios y aviso de IA; `subtitles.srt` con cues de `words.json` (RF-73).
    3. Borrar `gate.json` y repetir `stage publish` → código ≠ 0 y sin reescritura de sidecars (RF-77).
    4. `npm run studio -- new --topic "Prueba de gate" --engine board --engine-reason "prueba" --by "operador"` crea `002-prueba-de-gate` (nace `voice_mode = test`); `npm run studio -- stage gate --piece 002-prueba-de-gate --by "operador"` → `blocked` con motivo `voice-mode-test`; su `publish.md` conserva solo el placeholder y no hay `subtitles.srt`.
    5. Quitar una casilla o su dato exigido → bloqueo que nombra casilla y dato (RF-72); `node --test tests/unit/gate.test.mjs` cubre `voice-test-only-provider`, `voice-license-unconfirmed` y `voice-mode-test`.
    6. `publish.md` con una fuente que no está en `research.md` → rechazo (RF-74) en `node --test tests/unit/publish.test.mjs`.
    7. `npm test` verde; `gate.json` incluye fecha, responsable, `render_hash` y línea de `voice.log` (RF-75).

- [ ] **T9. `verify:fixtures` (14 casos), endurecimiento de `verify:env` y runbook.**
  - Objetivo: contrato de N-11 completo y offline, más los chequeos que faltan de entorno/seguridad.
  - Archivos: `fixtures/<14 casos>/*`, `src/verify/{fixtures,env}.mjs`, `src/commands/verify-fixtures.mjs`, `src/verify/env.mjs` (identidad, motores, backup, binarios), `docs/runbook.md`, `tests/unit/fixtures-runner.test.mjs`.
  - RF: RF-4, RF-78, RF-79, RF-85, RF-86 · RNF-2, RNF-5, RNF-12, RNF-13, RNF-14.
  - Depende de: T6, T7, T8.
  - Hecho cuando:
    1. `npm run studio -- verify:fixtures` → código 0, 14/14 casos con su motivo esperado, sin red, sin crédito y sin escribir en `projects/`.
    2. `npm run studio -- verify:fixtures --case voice-mode-test` → ejecuta solo ese caso y devuelve 0.
    3. `node --test tests/unit/fixtures-runner.test.mjs` verde: un fixture con motivo esperado distinto al real hace fallar el runner (no basta con que el proceso falle).
    4. `npm run studio -- verify:env` → código 0 en ≤ 120 s y falla (≠ 0) al simular: `.venv` movido, ffmpeg fuera de PATH, motor sin `--version`, `backup_root` inexistente, binario versionado y `tokens` ≠ 61.
    5. `git ls-files | Select-String -Pattern '\.(mp4|mp3|wav|webm|ttf|otf|onnx)$'` → sin resultados; `git ls-files | Select-String '^(clips|audio|out|\.venv|assets)/'` → sin resultados.
    6. `git grep -nE "(FISH_API_KEY|ELEVENLABS_API_KEY|sk-|xi-|Bearer)" -- . ":!.env.example"` → sin resultados (RNF-5).
    7. `docs/runbook.md` documenta instalación, cadena de voz con Kokoro, backup/restauración, medición de loudness y qué hacer ante fallos de motor.

- [ ] **T10. Puente desde la app y prueba de aislamiento.**
  - Objetivo: la app invoca el estudio por ruta sin lógica duplicada, y `Rmind/` queda intacta fuera de `.opencode/`.
  - Archivos: `Rmind/.opencode/skills/studio/SKILL.md`, `Rmind/.opencode/agent/studio-producer.md`; `rmind-studio/docs/runbook.md` (sección puente).
  - RF: RF-1, RF-2, RF-3 · RNF-1, RNF-9.
  - Depende de: T2, T9.
  - Hecho cuando:
    1. Desde `Rmind/`: `node "F:\escritorio\revelaciones-mentales\rmind-app\rmind-studio\src\cli.mjs" status; "exit=$LASTEXITCODE"` → `exit` = 0.
    2. Desde `Rmind/`: `npx tsc --noEmit; "exit=$LASTEXITCODE"` → `exit` = 0.
    3. `git -C Rmind status --porcelain` → solo rutas bajo `.opencode/` (skill y subagente) y la retirada del staging `specs/_rmind-studio/` documentada en su README; nada en `src/`, `android/`, `.expo/`.
    4. `git -C Rmind diff --name-only -- package.json package-lock.json` → vacío (RNF-9).
    5. La skill y el subagente no contienen reglas de producción: solo ruta absoluta `STUDIO_ROOT` y llamadas `node "<STUDIO_ROOT>/src/cli.mjs" <subcomando>`; `Select-String -Pattern 'voice|license|gate'` sobre ambos archivos → sin coincidencias.

---

## Notas de ejecución

- Orden real de dependencias: T1 → T2 → T3 → T4 → T5 → T6 → T7 → T8 → T9 → T10.
- Cada tarea termina con `npm test` en verde y, cuando aplica, `npm run studio -- verify:env`.
- `verify:fixtures` y `smoke:engines` no llevan el límite de 120 s de `verify:env`.
- No se produce ni publica ningún video de canal; los únicos MP4 son los del smoke (3 s).
- Datos resueltos: `backup_root` = `D:/revelaciones-backups/rmind-studio`; voz Kokoro = `em_alex`; `cinematic-skill` vendorizado en `vendor/cinematic-skill/` con commit de origen fijado en `docs/runbook.md`.

