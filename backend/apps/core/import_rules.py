"""Import boundaries between apps (CLAUDE.md "Architecture", D-034).

Apps talk to each other only through `services.py` (writes) and `selectors.py` (reads), and only
downwards through the layers. Any app may call `audit.services`, and every app may import `core`,
which imports no app. Tests and migrations are not checked: tests set up data across apps, and
migrations refer to other apps by name.
"""

import ast
from dataclasses import dataclass
from pathlib import Path

# Lower number = lower layer. An app may import only from apps in a lower layer.
LAYERS: dict[str, int] = {
    "core": 0,
    "audit": 1,
    "accounts": 2,
    "catalog": 3,
    "inventory": 4,
    "customers": 4,
    "promotions": 4,
    "sales": 5,
    "purchasing": 5,
    "reports": 6,
}
PUBLIC_MODULES = frozenset({"services", "selectors"})
# The one other module apps may import from below: the authentication layer every API view sits
# on (D-085). Business logic still goes through services and selectors.
EXTRA_PUBLIC = {"accounts": frozenset({"permissions"})}
SKIPPED_DIRS = frozenset({"tests", "migrations", "__pycache__"})


@dataclass(frozen=True)
class Violation:
    path: str
    line: int
    module: str
    reason: str

    def __str__(self) -> str:
        return f"{self.path}:{self.line}: imports {self.module}: {self.reason}"


def check_import(importer: str, module: str) -> str | None:
    """Why `importer` (an app name) may not import `module` (dotted), or None if it may."""
    parts = module.split(".")
    if parts[0] != "apps" or len(parts) < 2:
        return None  # not one of our apps
    target = parts[1]
    if target == importer:
        return None
    if target not in LAYERS:
        return f"unknown app '{target}' (add it to LAYERS in apps/core/import_rules.py)"
    if target == "core":
        return None
    if importer == "core":
        return "core imports no app"
    public = PUBLIC_MODULES | EXTRA_PUBLIC.get(target, frozenset())
    if len(parts) < 3 or parts[2] not in public:
        return f"only {target}.services or {target}.selectors may be imported"
    if target == "audit" and parts[2] == "services":
        return None
    if LAYERS[target] >= LAYERS[importer]:
        return f"{target} is not in a lower layer than {importer}"
    return None


def _imported_modules(tree: ast.AST) -> list[tuple[int, str]]:
    found: list[tuple[int, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found.extend((node.lineno, alias.name) for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            if node.module in ("apps", *(f"apps.{app}" for app in LAYERS)):
                # `from apps.sales import services` names the module itself.
                found.extend((node.lineno, f"{node.module}.{alias.name}") for alias in node.names)
            else:
                found.append((node.lineno, node.module))
    return found


def find_violations(apps_dir: Path) -> list[Violation]:
    """Every forbidden cross-app import in the non-test code under `apps_dir`."""
    violations: list[Violation] = []
    for path in sorted(apps_dir.rglob("*.py")):
        relative = path.relative_to(apps_dir)
        if len(relative.parts) < 2 or SKIPPED_DIRS.intersection(relative.parts):
            continue
        importer = relative.parts[0]
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for line, module in _imported_modules(tree):
            reason = check_import(importer, module)
            if reason:
                violations.append(Violation(f"apps/{relative}", line, module, reason))
    return violations
