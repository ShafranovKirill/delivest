"""Physical evidence for the mutual context pairs in the D00 snapshot.

The pair inventory is pinned to the audited gitlinks. Current exception
registries are deliberately not used to reconstruct removed directions.
"""

import collections
import json
import re
import subprocess

BASE_LINKS = {
    "server": ("51716af2c783a6de1305f0a3f43286e41adb67f0", "scripts/athena_graph_exceptions.json", "context_cycle"),
    "client": ("edea8f9a420422eab451b9186469ba8f8b8a1ea5", "tools/athena-module-graph-exceptions.json", "Runtime cycle direction"),
}
RUNTIME_IMPORTS = {"import", "reexport", "dynamic_import"}


def audited_pairs(repo, root):
    sha, path, reason = BASE_LINKS[repo]
    content = subprocess.check_output(["git", "show", f"{sha}:{path}"], cwd=root / repo, text=True)
    directions = {(row["consumer"], row["target"]) for row in json.loads(content) if row["reason"] == reason}
    return sorted({tuple(sorted((source, target))) for source, target in directions
                   if source != target and (target, source) in directions})


def area(repo, path):
    if repo == "client":
        parts = path.split("/")
        return parts[1] if len(parts) > 2 and parts[0] == "modules" else None
    parts = path.split("/")
    if path == "lib/delivest_web.ex" or path.startswith("lib/delivest_web/"):
        return "Web"
    if len(parts) < 3 or parts[:2] != ["lib", "delivest"]:
        return None
    return parts[2].split(".")[0]


def physical_edges(repo, rows):
    """Keep every occurrence, including schema references and unresolved targets."""
    result = collections.defaultdict(list)
    module_paths = {row["target"]: row["path"] for row in rows if row["kind"] == "module"}
    for row in rows:
        if repo == "client":
            if row["kind"] not in RUNTIME_IMPORTS or row.get("typeOnly"):
                continue
            source, target = area(repo, row["path"]), area(repo, row["target"])
        else:
            if row["kind"] in {"module", "definition", "definition_public", "definition_private", "pipe"}:
                continue
            source = area(repo, row["path"])
            targets = []
            for module in re.findall(r"Delivest(?:Web)?(?:\.[A-Z][A-Za-z0-9_]*)+", str(row["target"])):
                path = module_paths.get(module)
                if path:
                    targets.append(area(repo, path))
        if repo == "client":
            targets = [target] if target else []
        for target in set(targets):
            if source and target and source != target:
                result[source, target].append({key: row[key] for key in ("path", "line", "module", "function", "arity", "kind", "target", "evidence")})
    return result


def pair_report(repo, root, old_rows, new_rows):
    old, new = physical_edges(repo, old_rows), physical_edges(repo, new_rows)
    pairs = []
    for left, right in audited_pairs(repo, root):
        directions = []
        for source, target in ((left, right), (right, left)):
            before, after = old[source, target], new[source, target]
            directions.append({"from": source, "to": target,
                               "before": {"count": len(before), "kinds": dict(collections.Counter(row["kind"] for row in before)), "occurrences": before},
                               "after": {"count": len(after), "kinds": dict(collections.Counter(row["kind"] for row in after)), "occurrences": after},
                               "evidence_state": "confirmed" if before else "unconfirmed_baseline"})
        pairs.append({"pair": [left, right], "directions": directions,
                      "mutual_current": all(direction["after"]["count"] for direction in directions)})
    return {"audited_gitlink": BASE_LINKS[repo][0], "pair_count": len(pairs), "pairs": pairs,
            "separate_evidence_before": separate_evidence(repo, old_rows),
            "separate_evidence_after": separate_evidence(repo, new_rows),
            "unconfirmed_baseline_directions": sum(direction["evidence_state"] != "confirmed" for pair in pairs for direction in pair["directions"])}


def separate_evidence(repo, rows):
    categories = ("type",) if repo == "client" else ("registration", "schema_association")
    found = {category: [] for category in categories}
    module_paths = {row["target"] for row in rows if row["kind"] == "module"}
    if repo == "server":
        found["unresolved_module_targets"] = []
    for row in rows:
        kind = row["kind"]
        category = None
        if repo == "client" and (kind.endswith("_type") or row.get("typeOnly")):
            category = "type"
        elif repo == "server":
            if kind == "registration":
                category = "registration"
            elif kind in {"schema", "association"}:
                category = "schema_association"
        if category:
            found[category].append({key: row.get(key) for key in ("path", "line", "module", "kind", "target", "evidence")})
        if repo == "server" and kind not in {"module", "definition", "definition_public", "definition_private", "pipe"}:
            for module in re.findall(r"Delivest(?:Web)?(?:\.[A-Z][A-Za-z0-9_]*)+", str(row["target"])):
                if module not in module_paths:
                    found["unresolved_module_targets"].append({"path": row["path"], "line": row["line"],
                                                                "module": row["module"], "kind": kind,
                                                                "target": row["target"], "candidate": module})
    return found


def runtime_components(rows):
    """Tarjan on direct runtime module imports; type imports never create edges."""
    edges = physical_edges("client", rows)
    return components(edges)


def components(edges):
    graph = collections.defaultdict(set)
    for (source, target), occurrences in edges.items():
        if occurrences:
            graph[source].add(target)
            graph.setdefault(target, set())
    index = 0
    stack, on_stack, numbers, low, groups = [], set(), {}, {}, []

    def visit(node):
        nonlocal index
        numbers[node] = low[node] = index
        index += 1
        stack.append(node)
        on_stack.add(node)
        for target in sorted(graph[node]):
            if target not in numbers:
                visit(target)
                low[node] = min(low[node], low[target])
            elif target in on_stack:
                low[node] = min(low[node], numbers[target])
        if low[node] == numbers[node]:
            members = []
            while True:
                member = stack.pop()
                on_stack.remove(member)
                members.append(member)
                if member == node:
                    break
            if len(members) > 1:
                groups.append(sorted(members))

    for node in sorted(graph):
        if node not in numbers:
            visit(node)
    return sorted(groups)
