"""Compare DDD call occurrences at two assembly gitlinks, independently of Athena."""

import collections
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
from ddd_pairs import BASE_LINKS, components, pair_report, physical_edges, runtime_components

ROOT = Path(__file__).resolve().parents[1]
NON_BLOCKING = {"module", "definition", "definition_public", "definition_private", "pipe"}
SIGNATURE_FIELDS = ("path", "module", "function", "arity", "kind", "target", "fingerprint")
CONTRACT_DIR = ROOT / "docs/ddd/contracts"


def git(*args, cwd=ROOT):
    return subprocess.check_output(["git", *args], cwd=cwd, text=True).strip()


def archive(repo, sha, destination):
    destination.mkdir(parents=True)
    with tempfile.TemporaryFile() as stream:
        subprocess.run(["git", "archive", "--format=tar", sha], cwd=ROOT / repo, stdout=stream, check=True)
        stream.seek(0)
        with tarfile.open(fileobj=stream) as tar:
            for member in tar.getmembers():
                target = (destination / member.name).resolve()
                if not target.is_relative_to(destination.resolve()) or member.issym() or member.islnk():
                    raise ValueError(f"unsafe archive member: {member.name}")
            tar.extractall(destination, filter="data")


def scan(repo, directory):
    if repo == "server":
        command = ["elixir", str(ROOT / "scripts/ddd_server.exs"), str(directory)]
    else:
        command = ["node", str(ROOT / "scripts/ddd_client_graph.mjs"), str(directory / "src")]
    output = subprocess.check_output(command, cwd=ROOT / repo, text=True)
    rows = [json.loads(line) for line in output.split("\n") if line.strip()]
    for row in rows:
        missing = [key for key in (*SIGNATURE_FIELDS, "line", "evidence") if key not in row]
        if missing:
            raise ValueError(f"{repo} scanner missing {missing}: {row}")
    return rows


def signature(row):
    return json.dumps({key: row.get(key) for key in SIGNATURE_FIELDS}, sort_keys=True, ensure_ascii=False)


def counts(rows):
    return collections.Counter(signature(row) for row in rows if row["kind"] not in NON_BLOCKING)


def registry(rows, repo, directory, owners):
    filename = "scripts/athena_graph_exceptions.json" if repo == "server" else "tools/athena-module-graph-exceptions.json"
    exceptions = json.loads((directory / filename).read_text())
    by_area = collections.Counter(row["module"].lower() for row in rows if isinstance(row["module"], str))
    by_path = collections.Counter(row["path"] for row in rows)
    module_paths = {row["target"]: row["path"] for row in rows if row["kind"] == "module"}
    by_pair = collections.defaultdict(list)
    for item in rows:
        target = item["target"]
        if repo == "server":
            target = module_paths.get(target.rpartition(".")[0], target)
        by_pair[(item["path"], target)].append({"line": item["line"], "kind": item["kind"], "target": item["target"]})
    owner_stages = {entry.get("owner", "").lower(): entry.get("target_stage", "D14") for entry in owners.get("entries", [])}
    owner_stages.update({group.get("owner", "").lower(): group.get("target_stage", "D14") for group in owners.get("table_groups", [])})
    owner_stages.update({"payments": "D09", "identity": "D02", "branches": "D02", "customers": "D02", "catalog": "D04", "net": "D04", "popular": "D05", "storefront": "D05", "marketing": "D11", "carts": "D06", "cart": "D06", "promo": "D06", "loyalty": "D06", "oms": "D08", "orders": "D08", "couriers": "D08", "fiscal": "D09", "crm": "D10", "integrations": "D10", "messages": "D11", "web": "D12", "client": "D12"})
    report = []
    for row in exceptions:
        count = by_path[row["consumer"]] or by_area[row["consumer"].lower()]
        matches = by_pair[(row["consumer"], row["target"])]
        # Athena's context pairs do not identify a call site. Preserve manual-review state.
        report.append({**row, "classification": "matched" if matches else "manual_review", "consumer_occurrences": count, "exact_pair_occurrences": len(matches), "occurrences": matches, "target_stage": row.get("target_stage", owner_stages.get(row["owner"].lower(), "D14")), "rejection_example": row.get("rejection_example", "additional call on an existing pair"), "review_date": row.get("review_date", "2027-01-01")})
    return report


def compare(base, current):
    return list((counts(current) - counts(base)).elements())


def load_contracts(directory=CONTRACT_DIR):
    contracts = {"server": {}, "client": {}}
    for path in sorted(directory.glob("D[0-9][0-9].json")):
        document = json.loads(path.read_text())
        if document.get("stage") != path.stem:
            raise ValueError(f"unexpected contract stage in {path}")
        for group in document.get("groups", []):
            add_contract_group(contracts, group)
    return contracts


def contract_entries(group):
    yield from group.get("calls", [])
    # Compact storage for exact, single-occurrence client reachability pairs.
    # This never permits a direct import or a call through the same endpoints.
    for source, targets in group.get("reachability", {}).items():
        if group["repo"] != "client" or not isinstance(targets, list) or not targets:
            raise ValueError(f"invalid client reachability for {source}")
        parts = source.split("/")
        module = parts[1] if parts[0] == "modules" and len(parts) > 2 else parts[0]
        for target in targets:
            if not isinstance(target, str) or not target:
                raise ValueError(f"invalid transitive target for {source}")
            yield {"signature": {"path": source, "module": module, "function": "<module>",
                                 "arity": 0, "kind": "transitive_import", "target": target,
                                 "fingerprint": "reachable"},
                   "max_total": 1, "evidence": f"Static import chain from {source} to {target}"}


def add_contract_group(contracts, group):
    repo = group.get("repo")
    metadata = {key: group.get(key) for key in ("owner", "reason", "review", "denial")}
    if repo not in contracts or not all(isinstance(value, str) and value.strip() for value in metadata.values()):
        raise ValueError(f"invalid DDD contract group: {group}")
    for entry in contract_entries(group):
        sig = entry.get("signature")
        if not isinstance(sig, dict) or set(sig) != set(SIGNATURE_FIELDS):
            raise ValueError(f"invalid DDD contract signature: {entry}")
        if not isinstance(entry.get("max_total"), int) or isinstance(entry["max_total"], bool) or entry["max_total"] < 1:
            raise ValueError(f"invalid DDD contract bound: {entry}")
        if not isinstance(entry.get("evidence"), str) or not entry["evidence"].strip():
            raise ValueError(f"missing DDD call evidence: {entry}")
        if sig["kind"] in NON_BLOCKING:
            raise ValueError(f"non-blocking contract is unnecessary: {entry}")
        key = signature(sig)
        if key in contracts[repo]:
            raise ValueError(f"duplicate DDD contract: {repo} {key}")
        contracts[repo][key] = {**metadata, "max_total": entry["max_total"], "evidence": entry["evidence"]}


def review_growth(base, current, contracts):
    old, new = counts(base), counts(current)
    approved, unapproved = [], []
    for key in (new - old).elements():
        contract = contracts.get(key)
        # A contract is a cap on total occurrences, not an allowance per diff.
        # Growth from a baseline that already contains this occurrence is denied.
        permitted = contract and old[key] == 0 and new[key] <= contract["max_total"]
        item = {**json.loads(key), "base_count": old[key], "current_count": new[key],
                "max_total": contract["max_total"] if contract else None,
                "owner": contract.get("owner") if contract else None,
                "reason": contract.get("reason") if contract else None,
                "review": contract.get("review") if contract else None,
                "denial": contract.get("denial") if contract else None,
                "evidence": contract.get("evidence") if contract else None}
        (approved if permitted else unapproved).append(item)
    return approved, unapproved


SNAPSHOT_WRITES = tuple(
    f"Delivest.{owner}.snapshot_{op}"
    for owner in ("Media", "Franchise", "Delivery", "Identity", "Net", "Integrations")
    for op in ("put", "attach", "lock")
)


def forbidden_operation(row):
    """Snapshot writes are transaction participants, never general-purpose commands."""
    if row["kind"] in NON_BLOCKING:
        return False
    target = row["target"]
    if target == "Delivest.Identity.snapshot_save_branch/1":
        return (row["path"], row["module"]) != (
            "lib/delivest/site_snapshot/branches.ex", "Delivest.SiteSnapshot.Branches"
        )
    return target.startswith(SNAPSHOT_WRITES) and (
        row["path"] != "lib/delivest/site_snapshot/apply.ex" or row["module"] != "Delivest.SiteSnapshot.Apply"
    )


def selftest():
    # Pair evidence uses actual defining paths, including multiple modules and Web.
    module = {"kind": "module", "target": "Delivest.Payments.Hidden",
              "path": "lib/delivest/payments/hidden.ex"}
    edge = {"path": "lib/delivest/oms/service.ex", "line": 7,
            "module": "Delivest.Oms.Service", "function": "run", "arity": 0,
            "kind": "command", "target": "Delivest.Payments.Hidden.run/0", "evidence": "call"}
    physical = physical_edges("server", [module, edge, {**edge, "line": 8},
                                         {**edge, "path": "lib/delivest_web/controllers/order.ex",
                                          "module": "DelivestWeb.Order"}])
    assert len(physical["oms", "payments"]) == 2
    assert len(physical["Web", "payments"]) == 1
    vue = lambda source, target, kind="import": {"path": f"modules/{source}/index.ts",
        "target": f"modules/{target}/index.ts", "kind": kind, "line": 1,
        "module": source, "function": "<module>", "arity": 0, "evidence": "import"}
    triangle = [vue("a", "b"), vue("b", "c"), vue("c", "a")]
    assert runtime_components(triangle) == [["a", "b", "c"]]
    assert runtime_components(triangle[:2] + [vue("c", "a", "import_type")]) == []
    one = {"path": "a", "module": "M", "function": "f", "arity": 1, "kind": "command", "target": "T", "line": 1, "evidence": "T.f()", "fingerprint": "one"}
    participant = {**one, "path": "lib/delivest/site_snapshot/apply.ex",
                   "module": "Delivest.SiteSnapshot.Apply", "kind": "command",
                   "target": "Delivest.Media.snapshot_put_file/2"}
    assert not forbidden_operation(participant)
    assert forbidden_operation({**participant, "target": "Delivest.Identity.snapshot_save_branch/1"})
    assert forbidden_operation({**participant, "path": "lib/delivest/other.ex", "kind": "delegation"})
    assert forbidden_operation({**participant, "module": "Delivest.SiteSnapshot.Apply.Nested"})
    assert forbidden_operation({**participant, "path": "lib/delivest_web/other.ex", "kind": "capture"})
    assert not compare([one], [{**one, "line": 2, "evidence": "changed"}])
    assert compare([one], [one, {**one, "line": 2}]) == [signature(one)]
    assert compare([one], [{**one, "path": "renamed"}])
    permit = {signature(one): {"max_total": 1}}
    assert len(review_growth([], [one], permit)[0]) == 1
    for changed in ({**one, "path": "renamed"}, {**one, "module": "M.Nested"},
                    {**one, "target": "Other"}, {**one, "fingerprint": "changed"}):
        assert review_growth([], [changed], permit)[1]
    assert review_growth([], [one, {**one, "line": 2}], permit)[1]
    assert review_growth([one], [one, {**one, "line": 2}], permit)[1]

    # Exercise the reviewed D03–D13 signatures, not just a synthetic call. Each
    # group must keep its own total cap and every signature field must match.
    for stage in ("D03", "D04", "D05", "D06", "D07", "D08", "D09", "D10", "D11", "D12", "D13"):
        document = json.loads((CONTRACT_DIR / f"{stage}.json").read_text())
        assert document["stage"] == stage and document["groups"]
        for group in document["groups"]:
            probe_group(group)
    print("ddd graph selftest OK")


def probe_group(group):
    entries = list(contract_entries(group))
    assert entries
    group_contracts = {"server": {}, "client": {}}
    add_contract_group(group_contracts, group)
    sample = next((entry for entry in entries if entry["signature"]["kind"] == "alias"), entries[0])
    row = {**sample["signature"], "line": 1, "evidence": sample["evidence"]}
    allowed = group_contracts[group["repo"]]
    if row["kind"] == "transitive_import":
        for kind in ("import", "dynamic_import", "reexport", "imported_call"):
            assert review_growth([], [{**row, "kind": kind}], allowed)[1]
    cap = sample["max_total"]
    assert len(review_growth([], [row] * cap, allowed)[0]) == cap
    assert review_growth([], [row] * (cap + 1), allowed)[1]
    assert review_growth([row], [row, row], allowed)[1]
    changes = {
        "path": f'{row["path"]}.moved',
        "module": f'{row["module"]}.Changed',
        "function": f'{row["function"]}_changed',
        "arity": 0 if row["arity"] is None else row["arity"] + 1,
        "kind": "sql" if row["kind"] != "sql" else "command",
        "target": f'{row["target"]}.Changed',
        "fingerprint": f'{row["fingerprint"]}changed',
    }
    for field, value in changes.items():
        assert review_growth([], [{**row, field: value}], allowed)[1], (group["owner"], field)


def main():
    if "--selftest" in sys.argv:
        selftest()
        return
    base = os.environ.get("BASE_SHA", "")
    if not base or set(base) == {"0"}:
        raise ValueError("BASE_SHA must identify the PR base or push before commit")
    report_path = Path(os.environ.get("DDD_GRAPH_REPORT", "ddd-graph-report.json"))
    report = {"base_assembly": base, "current_assembly": git("rev-parse", "HEAD"), "repositories": {}}
    failures = []
    try:
        owners = json.loads((ROOT / "docs/ddd/owners.json").read_text())
        contracts = load_contracts()
        with tempfile.TemporaryDirectory() as temp:
            for repo in ("server", "client"):
                base_link = git("rev-parse", f"{base}:{repo}")
                current_link = git("rev-parse", f"HEAD:{repo}")
                old_dir = Path(temp) / repo / "base"
                new_dir = Path(temp) / repo / "current"
                archive(repo, base_link, old_dir)
                archive(repo, current_link, new_dir)
                old_rows, new_rows = scan(repo, old_dir), scan(repo, new_dir)
                audited_link = BASE_LINKS[repo][0]
                if base_link == audited_link:
                    audited_rows = old_rows
                else:
                    audited_dir = Path(temp) / repo / "audited"
                    archive(repo, audited_link, audited_dir)
                    audited_rows = scan(repo, audited_dir)
                pairs = pair_report(repo, ROOT, audited_rows, new_rows)
                if repo == "client":
                    pairs["runtime_components_before"] = runtime_components(audited_rows)
                    pairs["runtime_components_after"] = runtime_components(new_rows)
                    if pairs["runtime_components_after"]:
                        failures.append(f"client: {len(pairs['runtime_components_after'])} runtime module cycles")
                else:
                    pairs["components_before"] = components(physical_edges(repo, audited_rows))
                    pairs["components_after"] = components(physical_edges(repo, new_rows))
                if repo == "server":
                    forbidden = [row for row in new_rows if forbidden_operation(row)]
                    report["unauthorized_snapshot_calls"] = forbidden
                    if forbidden:
                        failures.append(f"server: {len(forbidden)} unauthorized snapshot calls")
                growth = compare(old_rows, new_rows)
                approved, unapproved = review_growth(old_rows, new_rows, contracts[repo])
                report["repositories"][repo] = {"base_gitlink": base_link, "current_gitlink": current_link, "base_occurrences": len(old_rows), "current_occurrences": len(new_rows), "growth": [json.loads(key) for key in growth], "approved_growth": approved, "unapproved_growth": unapproved, "registry": registry(new_rows, repo, new_dir, owners), "pairs": pairs, "current": new_rows}
                if unapproved:
                    failures.append(f"{repo}: {len(unapproved)} unapproved dependency occurrences")
    except Exception as exc:
        report["error"] = str(exc)
        failures.append(str(exc))
    finally:
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    if failures:
        raise ValueError("; ".join(failures))
    print(f"DDD graph unchanged; report: {report_path}")


if __name__ == "__main__":
    main()
