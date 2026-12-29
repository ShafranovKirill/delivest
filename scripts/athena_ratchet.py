"""Reject restored graph exceptions against the PR base gitlinks."""

import json
import os
import subprocess
import sys


def git(*args, cwd=None):
    return subprocess.check_output(["git", *args], cwd=cwd, text=True).strip()


def edges(data):
    if not isinstance(data, list):
        raise ValueError("exceptions must be a JSON array")
    result = set()
    for row in data:
        if not isinstance(row, dict) or not all(row.get(key) for key in ("consumer", "target", "reason", "owner", "remove_when")):
            raise ValueError(f"invalid exception: {row!r}")
        edge = (row["consumer"], row["target"], row["reason"])
        if edge in result:
            raise ValueError(f"duplicate exception: {edge!r}")
        result.add(edge)
    return result


def reject_growth(current, previous):
    restored = current - previous
    if restored:
        raise ValueError(f"new or restored exceptions: {sorted(restored)}")


def check(base_sha):
    for repo, filename in (
        ("server", "scripts/athena_graph_exceptions.json"),
        ("client", "tools/athena-module-graph-exceptions.json"),
    ):
        base_gitlink = git("rev-parse", f"{base_sha}:{repo}")
        old_path = f"{base_gitlink}:{filename}"
        present = subprocess.run(["git", "cat-file", "-e", old_path], cwd=repo, capture_output=True)
        current = edges(json.load(open(os.path.join(repo, filename), encoding="utf-8")))
        if present.returncode:
            # Only the initial introduction of this file has no base exceptions.
            tree = git("ls-tree", base_gitlink, filename, cwd=repo)
            if tree:
                raise RuntimeError(f"cannot read existing {repo} baseline at {old_path}")
            continue
        previous = edges(json.loads(git("show", old_path, cwd=repo)))
        try:
            reject_growth(current, previous)
        except ValueError as exc:
            raise ValueError(f"{repo}: {exc}") from exc


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        assert edges([{"consumer": "a", "target": "b", "reason": "r", "owner": "o", "remove_when": "m"}]) == {("a", "b", "r")}
        reject_growth(set(), {("a", "b", "r")})
        try:
            reject_growth({("a", "b", "r")}, set())
        except ValueError:
            pass
        else:
            raise AssertionError("restored exception accepted")
        try:
            edges([{"consumer": "a"}])
        except ValueError:
            pass
        else:
            raise AssertionError("invalid row accepted")
        row = {"consumer": "a", "target": "b", "reason": "r", "owner": "o", "remove_when": "m"}
        try:
            edges([row, row])
        except ValueError:
            pass
        else:
            raise AssertionError("duplicate exception accepted")
        print("ratchet selftest OK")
    else:
        check(os.environ["BASE_SHA"])
        print("ratchet OK")
