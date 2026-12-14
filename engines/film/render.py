#!/usr/bin/env python
"""Motor `film`: adaptador del estudio sobre `cinematic-skill` (Python + Skia).

Contrato común: `--version` o `--input <escena.json> --output <mp4>`. Traduce la
escena del estudio (identidad, palabras, clips del banco) a un proyecto
cinematic-film efímero y delega el render en el `render.py` vendorizado.
"""
import json
import os
import pathlib
import shutil
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
VENDOR = ROOT / "vendor" / "cinematic-skill" / "skills" / "cinematic-film"
PIN = ROOT / "vendor" / "cinematic-skill" / "PINNED_COMMIT.txt"


def version():
    commit = "unknown"
    if PIN.exists():
        for line in PIN.read_text(encoding="utf-8").splitlines():
            if line.strip().lower().startswith("commit "):
                commit = line.split()[-1]
                break
    return f"film cinematic-skill {commit[:12]}"


def hex_rgb(value, fallback=(31, 18, 53)):
    try:
        text = value.strip().lstrip("#")
        return tuple(int(text[i : i + 2], 16) for i in (0, 2, 4))
    except Exception:
        return fallback


def scene_source(input_path):
    template = '''"""Escena generada por el motor film del estudio (efímera)."""
import json
import pathlib

from engine import BigText, Film, PenMark, Print

SPEC = json.loads(pathlib.Path(r"__INPUT__").read_text(encoding="utf-8"))
PALETTE = SPEC["identity"]["palette"]


def rgb(name):
    text = PALETTE[name].strip().lstrip("#")
    return tuple(int(text[i : i + 2], 16) for i in (0, 2, 4))


TITLE_RGB = rgb("ink")
ACCENT_RGB = rgb("primary")
BG_RGB = rgb("background")

LOOK = dict(
    board="charcoal.png",
    bg=BG_RGB,
    grade=(1.0, 1.0, 1.0),
    grain=0.024,
    glow=0.22,
    vignette=0.7,
    curve=0.26,
    dim=(4, 2, 10),
)


def build_film(doc):
    spec = SPEC
    duration = float(spec["duration_s"])
    film = Film(duration, fps=int(spec["format"]["fps"]), look=LOOK)
    film.fade_in, film.fade_out = 0.3, 0.3

    film.add(BigText(spec["title"], 0, -2150, 300, 0.0, rgb=TITLE_RGB, grunge=False, shadow=True))
    film.add(PenMark("underline", 0, -1840, 2100, 46, t_in=0.35, dur=0.45, width=26, rgb=ACCENT_RGB))

    # Insumos visuales del banco (RF-56): un fotograma por clip, colocado como print.
    clips = spec["clips"][:4]
    for index, clip in enumerate(clips):
        key = "clip-%d.png" % index
        x = (index - (len(clips) - 1) / 2) * (1150 if len(clips) > 1 else 0)
        film.add(
            Print(
                key,
                x,
                -320,
                1050,
                rot=(-3 if index % 2 == 0 else 3),
                t_in=0.4 + index * 0.5,
                border=0.03,
                pin=True,
                aspect=16 / 9,
            )
        )

    # Subtítulos quemados por palabra desde words.json (RF-54, RF-53).
    for word in spec["words"]:
        film.add(
            BigText(
                word["word"],
                0,
                2520,
                150,
                float(word["start"]),
                t_out=float(word["end"]),
                rgb=TITLE_RGB,
                grunge=False,
                shadow=True,
            )
        )

    film.cam(0.0, 0, -700, 1.0)
    film.cam(duration * 0.5, 0, -180, 1.02)
    film.cam(max(duration, 0.1), 0, 120, 1.05)
    return film
'''
    return template.replace("__INPUT__", input_path)


def make_prep(project, scene):
    prep = project / "assets" / "prep"
    prep.mkdir(parents=True, exist_ok=True)
    from PIL import Image
    import numpy as np

    rng = np.random.default_rng(7)
    noise = rng.random((512, 512)) ** 1.4
    rgb = (noise * 34 + 8).clip(0, 255).astype(np.uint8)
    Image.fromarray(rgb, "L").convert("RGBA").save(prep / "charcoal.png")

    for index, clip in enumerate(scene["clips"][:4]):
        out = prep / f"clip-{index}.png"
        result = subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-ss", "0.25", "-i", clip["file"], "-frames:v", "1", str(out)],
            capture_output=True,
            text=True,
        )
        if result.returncode != 0 or not out.exists():
            raise RuntimeError(f"no se pudo extraer el clip {clip['id']}: {result.stderr.strip()[:200]}")


def render(scene, input_path, output):
    project = pathlib.Path(output).resolve().parent / ".film-project"
    shutil.rmtree(project, ignore_errors=True)
    (project / "audio").mkdir(parents=True, exist_ok=True)

    text = " ".join(word["word"] for word in scene["words"])
    timing = {
        "total_duration": float(scene["duration_s"]),
        "segments": [{"id": 1, "start": 0.0, "end": float(scene["duration_s"]), "vo": text}],
    }
    (project / "audio" / "timing.json").write_text(json.dumps(timing, ensure_ascii=False, indent=2), encoding="utf-8")
    (project / "scene.py").write_text(scene_source(input_path), encoding="utf-8")
    make_prep(project, scene)

    workers = max(1, min(4, (os.cpu_count() or 2) - 1))
    result = subprocess.run(
        [
            sys.executable,
            str(VENDOR / "scripts" / "render.py"),
            "--project",
            str(project),
            "--size",
            "1080x1920",
            "--out",
            str(pathlib.Path(output).resolve()),
            "--audio",
            str(pathlib.Path(scene["audio"]).resolve()),
            "--workers",
            str(workers),
        ],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0 or not pathlib.Path(output).exists():
        tail = (result.stderr or result.stdout or "").strip().splitlines()[-4:]
        raise RuntimeError(f"cinematic-skill falló (exit {result.returncode}): {' | '.join(tail)}")
    shutil.rmtree(project, ignore_errors=True)


def main(argv):
    args = {"input": None, "output": None}
    for index, arg in enumerate(argv):
        if arg == "--version":
            print(version())
            return 0
        if arg == "--input":
            args["input"] = argv[index + 1]
        if arg == "--output":
            args["output"] = argv[index + 1]
    if not args["input"] or not args["output"]:
        sys.stderr.write("uso: render.py --input <escena.json> --output <video.mp4> | --version\n")
        return 2

    input_path = str(pathlib.Path(args["input"]).resolve())
    scene = json.loads(pathlib.Path(input_path).read_text(encoding="utf-8"))
    render(scene, input_path, args["output"])
    print(f"film: {pathlib.Path(args['output']).resolve()}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
