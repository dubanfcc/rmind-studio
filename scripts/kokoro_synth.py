"""Síntesis Kokoro-82M local (0 red, 0 costo) para rmind-studio (T4).

Lee un payload JSON por stdin, sintetiza con `kokoro-onnx` usando los artefactos
ONNX ya cacheados en `audio/models/kokoro/` y escribe un WAV mono 16-bit. Imprime
en stdout una única línea con el marcador `KOKORO_JSON:` seguida de las métricas
(sample rate, muestras, duración, RMS, pico) para que Node las valide.

El paquete `kokoro-onnx` espera un `.npz` de voces; los artefactos cacheados son
`.bin` crudos (float32, forma 510x1x256). Este script deriva `voices.npz` una vez
(si falta) a partir de los `.bin` y lo reutiliza.
"""

import json
import os
import sys
import wave

import numpy as np
from kokoro_onnx import Kokoro

MARKER = "KOKORO_JSON:"
VOICE_FRAMES = 510
VOICE_DIM = 256


def build_voices_npz(voices_dir, out_npz):
    bundle = {}
    for name in sorted(os.listdir(voices_dir)):
        if not name.endswith(".bin"):
            continue
        arr = np.fromfile(os.path.join(voices_dir, name), dtype=np.float32)
        if arr.size != VOICE_FRAMES * VOICE_DIM:
            continue
        bundle[name[:-4]] = arr.reshape(VOICE_FRAMES, 1, VOICE_DIM)
    if not bundle:
        raise SystemExit("no se encontraron voces .bin válidas para construir voices.npz")
    np.savez(out_npz, **bundle)
    return len(bundle)


def write_wav(path, audio, sample_rate):
    clipped = np.clip(np.asarray(audio, dtype=np.float32), -1.0, 1.0)
    pcm = (clipped * 32767.0).astype("<i2")
    with wave.open(path, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(int(sample_rate))
        handle.writeframes(pcm.tobytes())


def main():
    payload = json.load(sys.stdin)
    model = payload["model"]
    voices_dir = payload["voices_dir"]
    npz = payload["npz"]
    if not os.path.exists(npz):
        build_voices_npz(voices_dir, npz)

    engine = Kokoro(model, npz)
    audio, sample_rate = engine.create(
        payload["text"],
        voice=payload["voice"],
        speed=float(payload.get("speed", 1.0)),
        lang=payload.get("lang", "en-us"),
    )
    audio = np.asarray(audio, dtype=np.float32)
    write_wav(payload["out"], audio, sample_rate)

    rms = float(np.sqrt(np.mean(audio.astype(np.float64) ** 2))) if audio.size else 0.0
    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    metrics = {
        "sample_rate": int(sample_rate),
        "samples": int(audio.size),
        "duration_s": (float(audio.size) / sample_rate) if sample_rate else 0.0,
        "rms": rms,
        "peak": peak,
        "voice": payload["voice"],
    }
    print(MARKER + json.dumps(metrics))
    sys.stdout.flush()


if __name__ == "__main__":
    main()
