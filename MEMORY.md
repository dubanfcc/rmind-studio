# MEMORY.md — rmind-studio

Memoria del estudio entre sesiones. Máximo ~50 líneas.
Última actualización: 2026-12-07

## Estado
- **T1 (cerrada)**: entorno reproducible. Python 3.12.10 per-usuario + `.venv`; dependencias
  pineadas (`skia-python`, `numpy`, `pillow`, `faster-whisper` + transitivas); modelos whisper
  tiny y Kokoro-82M ONNX cacheados en `audio/models/`; `verify:env` 9/9; `npm run lint` verde.
- **T2 (cerrada)**: repo git propio, gobierno SDD, configs (`identity` 61 tokens, `engines`,
  `voices`, `budget`) y CLI base `new`/`stage`/`status` con lifecycle de 10 etapas.
- **Próximo**: T3 (research, guion, beats, aprobación, claims).

## Decisiones
- `backup_root = D:/revelaciones-backups/rmind-studio` (unidad D, escribible).
- Voz de marca Kokoro = `em_alex`, `kind=preset` (se usa en T4). Presupuesto 0 USD/mes.
- `cinematic-skill` se vendoriza en `vendor/cinematic-skill/` con LICENSE; commit pinnado en
  `docs/runbook.md` (T7). Motores: `engines/board` y `engines/film` (adaptador).
- Media dentro del árbol y gitignored; backup externo (RF-86, RNF-13).
- `new` crea los 10 artefactos de RF-15 (incluye `attestation.json` placeholder, estructura N-9 en `null`); la emisión
  real de sidecars ocurre solo tras el gate.

## Pendientes
- T3–T10 del plan 001 (pipeline textual, voz, timings, banco, motores, gate, verify, puente).
- HyperFrames y el adaptador `film` aún no existen: `verify:env` los comprobará en T9.

## Aprendizajes
- En esta máquina `npm` vía `npm.ps1` está interceptado por un hook `rtk` que corrompe la
  salida; usar `cmd /c "npm …"` o `npm.cmd` para exit codes reales.
- Los Python 3.14/3.11 del sistema están rotos (`importlib._abc`): no usarlos.
