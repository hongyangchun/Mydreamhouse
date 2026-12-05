"""
Headless Blender Scene Geometry Equivalence Verifier.

Compares the live `build_scene.build_in_memory()` object snapshot against the
pre-refactor baseline `tests/python/baselines/scene_objects.sha`.
"""
import argparse
import os
import sys

SCRIPTS_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

from dump_scene_snapshot import DEFAULT_BASELINE, compute_scene_snapshot_lines  # noqa: E402


def _load_map(lines: list[str]) -> dict[str, str]:
    mapping = {}
    for line in lines:
        stripped = line.rstrip("\n")
        if not stripped:
            continue
        name, digest = stripped.split("\t", 1)
        mapping[name] = digest
    return mapping


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Verify Blender scene snapshot against baseline.")
    parser.add_argument("--baseline", default=DEFAULT_BASELINE, help="Baseline snapshot path")
    args = parser.parse_args(argv)

    if not os.path.exists(args.baseline):
        print(f"[SNAPSHOT FAIL] Baseline file not found: {args.baseline}", file=sys.stderr)
        sys.exit(1)

    with open(args.baseline, "r", encoding="utf-8") as fh:
        expected = _load_map(fh.readlines())
    actual = _load_map(compute_scene_snapshot_lines())

    missing = sorted(set(expected) - set(actual))
    extra = sorted(set(actual) - set(expected))
    changed = sorted(k for k in set(expected) & set(actual) if expected[k] != actual[k])

    if missing or extra or changed:
        print(
            f"[SNAPSHOT FAIL] Mismatch detected: missing={len(missing)}, extra={len(extra)}, changed={len(changed)}",
            file=sys.stderr,
        )
        for label, items in (("Missing", missing), ("Extra", extra), ("Changed", changed)):
            if items:
                preview = ", ".join(items[:30])
                suffix = f" (+{len(items) - 30} more)" if len(items) > 30 else ""
                print(f"  {label}: {preview}{suffix}", file=sys.stderr)
        print(
            "  Investigate diffs as regressions or spec data errors first; never regenerate tests/python/baselines/scene_objects.sha just to pass.",
            file=sys.stderr,
        )
        sys.exit(1)

    print(f"[SNAPSHOT OK] Verified {len(actual)} objects (0 diffs)")


if __name__ == "__main__":
    main()
