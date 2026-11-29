"""
Python / Blender Architecture Guardrails (Enforceable Architecture).

Enforces:
1. All `blender/*.py` files compile cleanly (`py_compile`).
2. `shared/scene_spec.json` and `blender/scene_spec.py` load cleanly.
3. Zero circular imports among `blender/*.py` modules.
4. Pure-Python modules (`scene_spec.py`, `generate_blueprint.py`, `fetch_assets.py`,
   `assemble_video.py`) MUST NOT import `bpy` or `bmesh`.
5. Canonical definitions remain unique:
   - `set_collection_render_visible` only in `config.py`
   - `smoothstep`, `natural_shore_y`, `art_lake_wobble`, `art_lake_point` only in `scene_spec.py`
   - `PROJECT_DIR` path bootstrap only in `scene_spec.py`
6. No unused top-level `import` bindings in `blender/*.py` (except explicit `# noqa`).
"""
import ast
import os
import py_compile
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLENDER_DIR = os.path.join(ROOT, "blender")
if BLENDER_DIR not in sys.path:
    sys.path.insert(0, BLENDER_DIR)

PURE_PYTHON_MODULES = {
    "scene_spec",
    "generate_blueprint",
    "fetch_assets",
    "assemble_video",
}

CANONICAL_FUNCTIONS = {
    "set_collection_render_visible": "config",
    "smoothstep": "scene_spec",
    "_smoothstep": "scene_spec",
    "natural_shore_y": "scene_spec",
    "art_lake_wobble": "scene_spec",
    "art_lake_point": "scene_spec",
}

FORBIDDEN_BLENDER_MODULES = {"bpy", "bmesh"}


def check_syntax(py_files):
    for path in py_files:
        py_compile.compile(path, doraise=True)


def parse_modules(py_files):
    parsed = {}
    for path in py_files:
        mod_name = os.path.splitext(os.path.basename(path))[0]
        with open(path, "r", encoding="utf-8") as f:
            source = f.read()
        parsed[mod_name] = (path, source, ast.parse(source, filename=path))
    return parsed


def check_dependencies_and_constraints(parsed):
    errors = []
    local_modules = set(parsed.keys())
    graph = {m: set() for m in local_modules}

    for mod_name, (path, source, tree) in parsed.items():
        top_defs = set()
        for node in tree.body:
            if isinstance(node, ast.FunctionDef):
                top_defs.add(node.name)
            elif isinstance(node, ast.Assign):
                for tgt in node.targets:
                    if isinstance(tgt, ast.Name) and tgt.id == "PROJECT_DIR" and mod_name != "scene_spec":
                        errors.append(f"{path}: duplicate PROJECT_DIR definition (must import from scene_spec)")

        for fn_name, owner_mod in CANONICAL_FUNCTIONS.items():
            if fn_name in top_defs and mod_name != owner_mod:
                errors.append(f"{path}: duplicate function `{fn_name}` (canonical owner is `{owner_mod}.py`)")

        # Track top-level imports & check unused imports / forbidden bpy imports
        imported_names = []
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    root_mod = alias.name.split(".")[0]
                    if mod_name in PURE_PYTHON_MODULES and root_mod in FORBIDDEN_BLENDER_MODULES:
                        errors.append(f"{path}: pure-Python module must not import `{alias.name}`")
                    if root_mod in local_modules:
                        graph[mod_name].add(root_mod)
                    if node in tree.body:
                        imported_names.append((alias.asname or root_mod, node.lineno))
            elif isinstance(node, ast.ImportFrom) and node.module:
                root_mod = node.module.split(".")[0]
                if mod_name in PURE_PYTHON_MODULES and root_mod in FORBIDDEN_BLENDER_MODULES:
                    errors.append(f"{path}: pure-Python module must not import from `{node.module}`")
                if root_mod in local_modules:
                    graph[mod_name].add(root_mod)
                if node in tree.body:
                    for alias in node.names:
                        if alias.name != "*":
                            imported_names.append((alias.asname or alias.name, node.lineno))

        used_names = {
            n.id
            for n in ast.walk(tree)
            if isinstance(n, ast.Name)
        }
        lines = source.splitlines()
        for sym, lineno in imported_names:
            line_txt = lines[lineno - 1] if 0 < lineno <= len(lines) else ""
            if "noqa" in line_txt:
                continue
            if sym not in used_names:
                errors.append(f"{path}:{lineno}: unused top-level import `{sym}`")

    # Cycle detection via DFS
    visiting = set()
    visited = set()

    def dfs(node, stack):
        visiting.add(node)
        stack.append(node)
        for dep in sorted(graph[node]):
            if dep in visiting:
                cycle = " -> ".join(stack[stack.index(dep):] + [dep])
                errors.append(f"Circular Python import detected: {cycle}")
            elif dep not in visited:
                dfs(dep, stack)
        stack.pop()
        visiting.remove(node)
        visited.add(node)

    for mod in sorted(local_modules):
        if mod not in visited:
            dfs(mod, [])

    return errors


def main():
    import scene_spec  # noqa: F401 - verifies shared/scene_spec.json loads cleanly

    py_files = sorted(
        os.path.join(BLENDER_DIR, fn)
        for fn in os.listdir(BLENDER_DIR)
        if fn.endswith(".py")
    )
    check_syntax(py_files)
    parsed = parse_modules(py_files)
    errors = check_dependencies_and_constraints(parsed)
    if errors:
        print("Python architecture check FAILED:")
        for err in errors:
            print(f"  - {err}")
        sys.exit(1)
    print(f"[ARCH OK] Python modules verified ({len(py_files)} files, 0 cycles, pure-Python isolation intact)")


if __name__ == "__main__":
    main()
