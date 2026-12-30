#!/usr/bin/env python3
"""
Builds dist/skill_distiller-v<version>.toolpkg from manifest.json, README.md,
and src/**/*.js. Runs the full security + Hermes test suite and scripts/check.mjs
as a mandatory release gate before emitting the package.
"""
import json
import os
import pathlib
import subprocess
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent


def run_gate(cmd):
    print(f"[gate] {' '.join(cmd)}")
    proc = subprocess.run(cmd, cwd=str(ROOT))
    if proc.returncode != 0:
        sys.exit(proc.returncode)


def main():
    run_gate(["node", "tests/run.mjs"])
    run_gate(["node", "scripts/check.mjs"])

    manifest_path = ROOT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    version = manifest["version"]

    out_dir = ROOT / "dist"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_pkg = out_dir / f"skill_distiller-v{version}.toolpkg"

    src_root = ROOT / "src"
    entries = []
    for dirpath, _, filenames in os.walk(src_root):
        for fname in filenames:
            full = pathlib.Path(dirpath) / fname
            rel = full.relative_to(src_root).as_posix()
            if fname.endswith(".js"):
                entries.append((f"dist/{rel}", full))
            elif rel == "dependencies/subagents-api.ts":
                entries.append((f"src/{rel}", full))

    readme_bytes = (ROOT / "README.md").read_text(encoding="utf-8").replace("\r\n", "\n").encode("utf-8")
    manifest_bytes = manifest_path.read_text(encoding="utf-8").replace("\r\n", "\n").encode("utf-8")

    entries.sort(key=lambda item: item[0])

    with zipfile.ZipFile(out_pkg, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        zf.writestr("manifest.json", manifest_bytes)
        zf.writestr("README.md", readme_bytes)
        for arcname, full in entries:
            zf.write(full, arcname=arcname)

    with zipfile.ZipFile(out_pkg, "r") as vz:
        bad = vz.testzip()
        if bad is not None:
            raise RuntimeError(f"Corrupt zip entry: {bad}")
        names = vz.namelist()
        print(f"[pack] OK -> {out_pkg} ({out_pkg.stat().st_size} bytes, {len(names)} files, version={version})")


if __name__ == "__main__":
    main()
