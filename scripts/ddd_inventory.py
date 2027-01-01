#!/usr/bin/env python3
"""Compare DDD owners with the migrated PostgreSQL public schema.

Run after ecto.migrate with PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE set.
Only public base/partitioned tables count for ownership. Views are reported
separately and do not masquerade as writable tables.
"""

import argparse
import json
import os
from pathlib import Path
import subprocess
import sys


SQL = """
WITH public_relations AS (
  SELECT c.oid, c.relname AS name, c.relkind
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm')
)
SELECT COALESCE(json_agg(json_build_object(
  'name', t.name,
  'kind', CASE t.relkind WHEN 'p' THEN 'partitioned' WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized_view' ELSE 'table' END,
  'view_definition', CASE WHEN t.relkind IN ('v', 'm') THEN pg_catalog.pg_get_viewdef(t.oid, true) ELSE NULL END,
  'columns', COALESCE((
    SELECT json_agg(json_build_object(
      'name', a.attname,
      'type', pg_catalog.format_type(a.atttypid, a.atttypmod),
      'nullable', NOT a.attnotnull,
      'generated', a.attgenerated,
      'default', pg_catalog.pg_get_expr(d.adbin, d.adrelid)
    ) ORDER BY a.attnum)
    FROM pg_catalog.pg_attribute a
    LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
  ), '[]'::json),
  'triggers', COALESCE((
    SELECT json_agg(json_build_object(
      'name', tr.tgname,
      'definition', pg_catalog.pg_get_triggerdef(tr.oid, true)
    ) ORDER BY tr.tgname)
    FROM pg_catalog.pg_trigger tr
    WHERE tr.tgrelid = t.oid AND NOT tr.tgisinternal
  ), '[]'::json)
) ORDER BY t.name), '[]'::json)
FROM public_relations t;
""".strip()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    manifest = json.loads(args.manifest.read_text())
    groups = manifest["table_groups"]
    declared = {}
    duplicates = []
    for group in groups:
        for table in group["tables"]:
            if table in declared:
                duplicates.append(table)
            declared[table] = group["owner"]

    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "public-schema.sql").write_text(SQL + "\n")
    report = {
        "manifest": str(args.manifest),
        "basis": manifest.get("basis", {}),
        "declared_count": len(declared),
        "duplicates": sorted(set(duplicates)),
        "tables": [],
        "views": [],
        "unknown": [],
        "declared_but_absent": [],
        "migrated_database": False,
    }
    if not os.environ.get("PGDATABASE"):
        print("PGDATABASE is required for the migrated test database", file=sys.stderr)
        return 2
    try:
        result = subprocess.run(
            ["psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1"],
            input=SQL,
            text=True,
            capture_output=True,
            check=True,
        )
        relations = json.loads(result.stdout.strip())
    except (OSError, subprocess.CalledProcessError, json.JSONDecodeError) as exc:
        print(f"PostgreSQL inventory failed: {exc}", file=sys.stderr)
        if isinstance(exc, subprocess.CalledProcessError):
            print(exc.stderr, file=sys.stderr)
        return 2

    tables = [rel for rel in relations if rel["kind"] in ("table", "partitioned")]
    views = [rel for rel in relations if rel["kind"] in ("view", "materialized_view")]
    actual = {table["name"] for table in tables}
    report["tables"] = [dict(table, owner=declared.get(table["name"])) for table in tables]
    report["views"] = views
    report["unknown"] = sorted(actual - declared.keys())
    report["declared_but_absent"] = sorted(declared.keys() - actual)
    report["migrated_database"] = "schema_migrations" in actual and bool(actual - {"schema_migrations", "oban_jobs", "oban_peers"})
    (args.output / "public-schema.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(
        f"DDD inventory: {len(actual)} actual public tables, "
        f"{len(declared)} declared, {len(report['unknown'])} unknown, "
        f"{len(report['duplicates'])} duplicate declarations"
    )
    for table in report["unknown"]:
        print(f"unknown public table: {table}", file=sys.stderr)
    for table in report["duplicates"]:
        print(f"duplicate manifest table: {table}", file=sys.stderr)
    if not report["migrated_database"]:
        print("database has no schema_migrations or no application tables", file=sys.stderr)
    return 1 if report["unknown"] or report["duplicates"] or not report["migrated_database"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
