# venv en Linux (Ubuntu 26.04 · Python 3.14)

Hallazgo verificado el 2026-12-14 durante el paso de dependencias del estudio en
Ubuntu. Complementa `docs/runbook.md` (que sigue siendo Windows-first) sin
cambiarlo: **no** se ha parcheado todavía `src/core/paths.mjs` ni
`config/engines.json`.

## El gate no falla por la versión de Python

`npm run verify:env` reporta:

```text
FAIL python-venv — no existe .venv/Scripts/python.exe
FAIL aligner     — falta el venv: no se puede comprobar faster-whisper
```

`src/verify/env.mjs` hace `existsSync(PATHS.venvPython)` **antes** de ejecutar
nada, y `PATHS.venvPython` está fijado a `.venv/Scripts/python.exe` (ver
`src/core/paths.mjs`). En Linux el intérprete vive en `.venv/bin/python`: el
gate falla por la ruta, no porque 3.12 sea imprescindible.

## Prueba real sobre Python 3.14.4 (venv fuera del árbol)

Se creó un venv de prueba en `/tmp` con el Python 3.14.4 del sistema, se
instalaron las dependencias y se ejecutó el alineador de verdad sobre
`projects/001-prueba-de-calibracion/voice/audio.wav`. **Todo pasó.** El venv de
prueba se borró después; el proyecto quedó igual.

| Paquete | Versión pineada | Estado en 3.14 |
|---|---|---|
| `faster-whisper` | 1.2.1 | ✅ importa y alinea |
| `ctranslate2` | 4.9.2 | ✅ rueda `cp314` manylinux x86_64 |
| `av` | 19.0.2 | ✅ (resuelta 19.1.0) |
| `skia-python` | 144.1 | ✅ importa |
| `onnxruntime` | 1.32.0 | ✅ importa |
| `numpy` / `pillow` / `tokenizers` | 2.5.5 / 13.0.0 / 0.23.3 | ✅ |
| `huggingface-hub` | 2.6.0 (transitiva) | ✅ (resuelta 2.7.0, sin techo de versión) |
| **`kokoro-onnx`** | 0.6.1 | ❌ `Requires-Python >=3.10,<3.14` |

Salida del alineador (`scripts/align_whisper.py`, modelo `tiny`, 2 s):

```text
ALIGN_JSON:{"duration_s": 5.547, "words": [{"word": "Explicamos", "start": 2.78, ...}]}
```

## Consecuencia

1. **El alineador no necesita 3.12.** El único bloqueo es el venv portable.
2. **`kokoro-onnx` sí lo necesita**: su `requires_python` excluye 3.14 a
   propósito. La voz local (Kokoro) es lo único que obliga a 3.12.
3. `python3.14-venv` y `python3-pip` **no** están instalados y `ensurepip`
   falta; apt sí ofrece los paquetes, pero requieren `sudo`. Alternativa sin
   root usada en la prueba: `python3 -m venv --without-pip .venv` y luego
   `python .venv/bin/python /ruta/get-pip.py`.

## Pendiente (no hecho)

- Portar `PATHS.venvPython` y el `entry` de `film` en `config/engines.json` a
  `process.platform` (`Scripts/python.exe` en Windows, `bin/python` en Linux).
  Es el arreglo que desbloquea el gate en ambos SO **sin** bajar la exigencia
  de versión.
- Decidir si el estudio queda en 3.14 (todo salvo Kokoro) o instala 3.12 para
  conservar la voz local.
