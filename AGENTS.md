# AGENTS.md — rmind-studio

Reglas para agentes que operan el estudio. Antes de tocar nada, leer
`.opencode/project.vars.md`, `docs/constitution.md`, `MEMORY.md` y la spec activa
(`specs/001-fabrica-video/`).

## Stack y estructura

- Node.js ESM (≥ 20) para el CLI y el motor `board`; Python 3.12 aislado en `.venv` para `film`
  y la alineación forzada; ffmpeg/ffprobe para render y loudness.
- `src/cli.mjs` despacha `new`, `stage`, `status` y `verify:env` (el resto llega por tareas).
- `src/pieces/` rige piezas y ciclo de vida; `src/identity/` valida la identidad visual;
  `src/budget/` acumula costos. `config/` es la configuración versionada.
- Media (`clips/`, `audio/`, `out/`, `assets/`, `.venv/`) dentro del árbol y fuera de git.

## Convenciones

- Código, nombres de campos y comandos en inglés; documentación e interfaz en español.
- Reutilizar los patrones existentes (módulos ESM, funciones puras, `node --test`).
- No añadir dependencias, tocar `engines/` ni cambiar esquemas de datos sin aprobación.

## Reglas SDD

- Modo `spec-anchored`: la especificación manda y se actualiza antes que el código.
- Si falta una decisión, **parar y preguntar**; no improvisar alcance.
- Flujo: explore → constitution → spec → clarify → plan → tasks → implement → validate.
- Actualizar `MEMORY.md` solo al cerrar una spec (máx. ~50 líneas).

## Límites

- **Nunca** tocar la app (`Rmind/…`): ni `src/`, ni `android/`, ni `.expo/`, ni manifiestos.
- Nunca commitear secretos: claves solo en `.env.local`; `.env.example` lista nombres.
- Nunca versionar media/binarios; el backup va a `backup_root`.
- No editar código vendorizado sin conservar su LICENSE y anotar el commit en el runbook.

## Verificación

- `npm test` y `npm run lint` deben pasar.
- `npm run studio -- verify:env` debe pasar (9/9) antes de cerrar tareas de entorno.
- Si una tarea toca el puente de la app, `npx tsc --noEmit` en `Rmind/` debe seguir en verde.
