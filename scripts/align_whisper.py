"""Alineación forzada local con faster-whisper (RF-45, RF-49).

Entrada por stdin: { audio, text, model, models_dir, language }.
Salida por stdout: `ALIGN_JSON:{ duration_s, words: [{ word, start, end }] }`.

El audio se decodifica con `wave` y se remuestrea a 16 kHz con numpy para no
depender de `av` (su API cambió y rompe `decode_audio` en esta máquina).
`initial_prompt` fija el texto exacto de los beats: el decodificado queda
constreñido al guion, sin llamar a ningún proveedor ni abrir la red.
"""

import json
import sys
import wave

MARKER = "ALIGN_JSON:"


def decode_wav(path, target_rate=16000):
    import numpy as np

    with wave.open(path, "rb") as handle:
        channels = handle.getnchannels()
        width = handle.getsampwidth()
        rate = handle.getframerate()
        frames = handle.readframes(handle.getnframes())

    if channels != 1 or width != 2:
        raise ValueError(f"WAV no soportado: canales={channels} ancho={width}")
    samples = np.frombuffer(frames, dtype=np.int16).astype("float32") / 32768.0
    if rate != target_rate:
        count = int(round(len(samples) * target_rate / rate))
        old_axis = np.linspace(0.0, 1.0, num=len(samples), endpoint=False)
        new_axis = np.linspace(0.0, 1.0, num=count, endpoint=False)
        samples = np.interp(new_axis, old_axis, samples).astype("float32")
    return samples, target_rate


def main():
    payload = json.load(sys.stdin)
    try:
        from faster_whisper import WhisperModel
    except Exception as exc:  # noqa: BLE001 - se reporta como alineador ausente
        print(json.dumps({"error": "aligner-missing", "detail": str(exc)}))
        return 1

    samples, rate = decode_wav(payload["audio"])
    model = WhisperModel(
        payload.get("model", "tiny"),
        device="cpu",
        compute_type="int8",
        download_root=payload["models_dir"],
    )
    segments, _info = model.transcribe(
        samples,
        word_timestamps=True,
        vad_filter=False,
        beam_size=5,
        temperature=0.0,
        language=payload.get("language", "es"),
        initial_prompt=payload["text"],
        condition_on_previous_text=False,
    )

    words = []
    for segment in segments:
        for word in segment.words or []:
            words.append(
                {
                    "word": word.word.strip(),
                    "start": round(float(word.start), 3),
                    "end": round(float(word.end), 3),
                }
            )

    result = {"duration_s": round(len(samples) / rate, 3), "words": words}
    print(f"{MARKER}{json.dumps(result, ensure_ascii=False)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
