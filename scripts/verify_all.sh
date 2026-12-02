#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WITH_BLENDER=0

if [[ "${1:-}" == "--with-blender" ]]; then
  WITH_BLENDER=1
fi

echo "==> 1/4 Python AST architecture check"
python3 "${ROOT_DIR}/scripts/check_architecture.py"

echo "==> 2/4 Python unit tests"
python3 -m unittest discover -s "${ROOT_DIR}/tests/python" -v

echo "==> 3/4 Web architecture & contract check"
node "${ROOT_DIR}/scripts/check_web_architecture.mjs"

echo "==> 4/4 Web unit tests & Vite production build"
(cd "${ROOT_DIR}/web" && npm test && npm run build)

if [[ "${WITH_BLENDER}" -eq 1 ]]; then
  BLENDER_BIN="${BLENDER_BIN:-$(command -v blender || echo /Applications/Blender.app/Contents/MacOS/Blender)}"
  if [[ ! -x "${BLENDER_BIN}" ]]; then
    echo "Blender binary not found: ${BLENDER_BIN}" >&2
    exit 1
  fi
  if [[ -z "${MYDREAMHOUSE_ASSETS_DIR:-}" && ! -d "${ROOT_DIR}/assets/textures" ]]; then
    MAIN_ASSETS="$(cd "${ROOT_DIR}/.." && pwd)/Mydreamhouse/assets"
    if [[ -d "${MAIN_ASSETS}/textures" ]]; then
      export MYDREAMHOUSE_ASSETS_DIR="${MAIN_ASSETS}"
    fi
  fi
  echo "==> Bonus: Headless Blender full scene build verification"
  "${BLENDER_BIN}" -b --python "${ROOT_DIR}/scripts/verify_blender_scene.py"
  echo "==> Bonus: Headless Blender geometry snapshot equivalence check"
  "${BLENDER_BIN}" -b --python "${ROOT_DIR}/scripts/verify_scene_snapshot.py"
fi

echo "ALL CHECKS PASSED."
