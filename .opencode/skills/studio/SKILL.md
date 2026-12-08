---
name: studio
description: Úsala para operar la fábrica de video rmind-studio (crear piezas, ejecutar etapas del pipeline, consultar estado y verificar el entorno) a través de su CLI; nunca dupliques reglas de producción fuera del estudio.
---

# Studio — operar la fábrica de video

Este repo (`rmind-studio`) es la fábrica. La app Rmind solo la invoca por ruta; esta skill es la
del propio estudio.

## Antes de actuar

1. Lee `.opencode/project.vars.md`, `docs/constitution.md` y `MEMORY.md`.
2. Lee la spec activa en `specs/001-fabrica-video/`.
3. Comprueba el entorno una vez por sesión:

```powershell
npm run studio -- verify:env
```

## Procedimiento

1. `npm run studio -- status` para ver piezas y etapas.
2. Crea una pieza solo con tema y motivo de motor explícitos:

```powershell
npm run studio -- new --topic "<tema>" --engine board|film --engine-reason "<motivo>" --by "<operador>"
```

3. Ejecuta una etapa a la vez y lee su salida y su código de salida:

```powershell
npm run studio -- stage <etapa> --piece <NNN-slug> [flags]
```

4. Tras cada etapa, `npm run studio -- status --piece <NNN-slug>` para ver qué quedó `ready`,
   `missing`, `blocked` o `failed` y por qué.

## Reglas duras

- El CLI es la única vía: no edites artefactos de una pieza a mano salvo los textos que la
  etapa pida al operador (research, script, attestation).
- Un bloqueo (`blocked`/`failed`) se reporta con su motivo; no lo rodees ni cambies de motor,
  proveedor o licencia por criterio propio (RF-18, RF-52).
- No uses red, claves ni gasto sin los flags/overrides que la etapa exija.
- No toques la app ni añadas dependencias.
- Nunca escribas secretos en logs, índices ni sidecars.
