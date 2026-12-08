"""Probe 021: download the glTF model the scene loads (not kept in git).

Seadogs Compass by Benny Weimer, Poly Haven, CC0 (https://polyhaven.com/a/seadogs_compass).
glTF 2.0 with 2k textures, 4 files, about 8.4 MB. The author allowed this download on 9 December 2026.

Run from the repository root:  python -I prototype/graphics/fetch_model.py
"""
import json
import pathlib
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "public" / "models" / "compass"
UA = {"User-Agent": "atlas-probe"}


def get(url: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()


def main() -> None:
    files = json.loads(get("https://api.polyhaven.com/files/seadogs_compass"))["gltf"]["2k"]["gltf"]
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / pathlib.Path(files["url"]).name).write_bytes(get(files["url"]))
    for rel, f in files["include"].items():
        target = OUT / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(get(f["url"]))
        print(rel, f["size"])


if __name__ == "__main__":
    main()
