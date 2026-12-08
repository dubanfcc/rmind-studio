# rmind-studio

Fábrica de piezas documentales verticales (9:16) para el canal de Rmind. Es un repositorio
**hermano** de la app: no la importa, no la modifica y funciona por sí solo.

Esta fase cubre **solo infraestructura** (spec `specs/001-fabrica-video/`): entornos, motores,
banco de recursos, cadena de voz, gate de autenticidad y verificación. Producir o publicar un
video de canal queda fuera.

## Requisitos

- Node.js ≥ 20
- Python **3.12** (el estudio crea su propio `.venv`; nunca usa el Python del sistema)
- ffmpeg/ffprobe en `PATH` con `ebur128`
- Ruta de backup externa escribible (`config/storage.json`)

Detalle e instalación: [`docs/runbook.md`](docs/runbook.md).

## Puesta en marcha

```powershell
npm run setup                    # venv + dependencias + modelos + backup_root (idempotente)
npm run studio -- verify:env     # gate de entorno: PASS/FAIL por chequeo, <= 120 s
```

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run studio -- new --topic "<tema>" --engine board\|film --engine-reason "<motivo>" [--by <nombre>]` | Crea una pieza `NNN-slug` con sus artefactos (`voice_mode = test`). |
| `npm run studio -- stage <etapa> --piece <NNN-slug> [flags]` | Ejecuta una etapa del pipeline. |
| `npm run studio -- status [--piece <NNN-slug>] [--json]` | Estado por etapa (`ready/missing/blocked/failed`) y costo acumulado. Exit 0 si la consulta se ejecuta. |
| `npm run studio -- verify:env` | Chequeo de entorno offline. |
| `npm test` | Pruebas unitarias (`node --test`). |
| `npm run lint` | Sintaxis de `.mjs` y validez de JSON. |

Códigos de salida: 0 = cumple; ≠ 0 = falla o falta un argumento. `status` siempre devuelve 0
salvo error de ejecución.

## Estructura

```text
config/      identidad (61 tokens), motores, voces y presupuesto
docs/        constitución y runbook
specs/       spec, plan y tareas (SDD)
src/         CLI y lógica (Node ESM, sin build)
engines/     motores board (HyperFrames) y film (cinematic-skill vendorizado)
vendor/      dependencias vendorizadas con su LICENSE
bank/        índice del banco y histórico de encuadre
tests/       node --test
fixtures/    casos de verificación
projects/    piezas (una carpeta por pieza)
clips/ audio/ out/ assets/ .venv/   media y entorno (gitignored, con backup externo)
```

## Datos y media

La media (`clips/`, `audio/`, `out/`, `assets/`, `.venv/`) vive dentro del árbol pero **nunca
entra a git**; se respalda en `backup_root`. Los secretos solo viven en `.env.local` (ignorado).
Ninguna clave es obligatoria para el camino Kokoro ($0).
