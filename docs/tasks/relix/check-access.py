#!/usr/bin/env python3
"""Compare catalog ownership access against the reviewed exact-line inventory."""

import difflib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
BASELINE = Path(__file__).with_name("access.json")
ROOTS = ("server/lib", "server/priv", "server/test", "examples", "scripts")
SUFFIXES = {".ex", ".exs", ".eex", ".heex", ".sql", ".sh", ".bash", ".py", ".ts", ".tsx", ".js", ".jsx", ".rb"}

# Match physical schema/table access, joins, old facade calls (also through aliases),
# the previous registry, and atom-style dynamic dispatch. Every matching line is
# reviewed by exact content and path in access.json, including repeated lines.
PHYSICAL = re.compile(
    r"\bEntityRelations?\b|\bentity_relations\b|\b(?:from_entity_type|to_entity_type)\b"
    r"|\bjoin_through\s*:|\bDelivest\.Relations\.Registry\b"
    r"|\bRelations\.\{[^\n}]*\bRegistry\b",
    re.IGNORECASE,
)
LEGACY = re.compile(r"\b(?:create_relation|delete_relation|list_target_ids|list_source_ids)(?!\w)|\brelated\?(?!\w)", re.IGNORECASE)


def matching_lines(source, path):
    test = path.startswith("server/test/") and path.endswith("_test.exs")
    return [line.strip() for line in source.splitlines() if PHYSICAL.search(line) or (not test and LEGACY.search(line))]


def inventory():
    missing = [scope for scope in ROOTS if not (ROOT / scope).is_dir()]
    if missing:
        raise RuntimeError("missing scan roots: " + ", ".join(missing))

    found = {}
    for scope in ROOTS:
        for path in sorted((ROOT / scope).rglob("*")):
            if not path.is_file() or path.suffix not in SUFFIXES:
                continue
            try:
                lines = matching_lines(path.read_text(encoding="utf-8"), path.relative_to(ROOT).as_posix())
            except UnicodeDecodeError as error:
                raise RuntimeError(f"cannot scan {path}: {error}") from error
            if lines:
                found[path.relative_to(ROOT).as_posix()] = lines
    return dict(sorted(found.items()))


def compare(actual, expected):
    a = json.dumps(actual, ensure_ascii=False, indent=2, sort_keys=True).splitlines()
    b = json.dumps(expected, ensure_ascii=False, indent=2, sort_keys=True).splitlines()
    return list(difflib.unified_diff(b, a, fromfile="access.json", tofile="current tree", lineterm=""))


def check_fixture(expected):
    fixture = Path(__file__).with_name("bypass.exs.fixture")
    examples = [line.strip() for line in fixture.read_text(encoding="utf-8").splitlines() if line.strip()]
    if len(examples) < 7:
        return ["control fixture has too few independent bypass examples"]
    failures = []
    for line in examples:
        # Each line is a separate would-be source file at an unreviewed working path.
        trial = dict(expected)
        trial["server/lib/bypass.ex"] = matching_lines(line, "server/lib/bypass.ex")
        if not trial["server/lib/bypass.ex"] or not compare(trial, expected):
            failures.append(f"control bypass escaped scan: {line}")
    return failures


def main():
    try:
        expected = json.loads(BASELINE.read_text(encoding="utf-8"))
        actual = inventory()
    except (OSError, ValueError, RuntimeError) as error:
        print(f"access inventory unavailable: {error}", file=sys.stderr)
        return 1

    delta = compare(actual, expected)
    if delta:
        print("\n".join(delta))
        return 1
    if "--inventory-only" not in sys.argv:
        failures = check_fixture(expected)
        if failures:
            print("\n".join(failures), file=sys.stderr)
            return 1
    print("catalog access inventory clean")
    return 0


if __name__ == "__main__":
    sys.exit(main())
