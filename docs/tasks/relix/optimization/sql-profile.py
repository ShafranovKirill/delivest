"""Profile synthetic Branch → Product reads on a disposable PostgreSQL cluster."""

import csv
import json
import os
import random
import statistics as st
import subprocess as sp
import tempfile
from pathlib import Path


def build_queries():
    sql = []
    keys = []
    rng = random.Random(9217)
    for version in ["453104ec", "692f375c"]:
        sql.append("""CREATE TABLE entity_relations(id uuid PRIMARY KEY,from_entity_type varchar(255) NOT NULL,from_id uuid NOT NULL,to_entity_type varchar(255) NOT NULL,to_id uuid NOT NULL,payload jsonb DEFAULT '{}',inserted_at timestamp(0) NOT NULL,updated_at timestamp(0) NOT NULL);
  CREATE INDEX entity_relations_to_entity_type_to_id_index ON entity_relations(to_entity_type,to_id);
  CREATE UNIQUE INDEX entity_relations_unique_index ON entity_relations(from_entity_type,from_id,to_entity_type,to_id);
  CREATE INDEX entity_relations_branch_fk_index ON entity_relations(from_id);""")
        for typ in ["Product", "Category", "Stock"]:
            col = typ.lower() + "_id"
            sql.append(
                f"ALTER TABLE entity_relations ADD COLUMN {col} uuid GENERATED ALWAYS AS (CASE WHEN to_entity_type='{typ}' THEN to_id END) STORED; CREATE INDEX entity_relations_{typ.lower()}_fk_index ON entity_relations({col}) WHERE {col} IS NOT NULL;"
            )
        if version == "692f375c":
            for col in "source_branch source_segment source_policy source_product target_branch_cascade target_branch_restrict target_client_cascade target_client_restrict target_segment_restrict".split():
                expr = (
                    "CASE WHEN from_entity_type='Branch' THEN from_id END"
                    if col == "source_branch"
                    else "NULL::uuid"
                )
                sql.append(
                    f"ALTER TABLE entity_relations ADD COLUMN {col}_id uuid GENERATED ALWAYS AS ({expr}) STORED; CREATE INDEX entity_relations_{col}_id_index ON entity_relations({col}_id) WHERE {col}_id IS NOT NULL;"
                )
            sql.append(
                "CREATE INDEX entity_relations_popular_position_index ON entity_relations(to_id,((payload->>'position')::integer)) WHERE from_entity_type='Product' AND to_entity_type='Branch';"
            )
        sql.append(
            """BEGIN; INSERT INTO entity_relations SELECT md5('id'||i)::uuid,'Branch',md5('branch'||greatest(0,i))::uuid,'Product',md5('target'||least(i,0))::uuid,'{}','2026-01-01','2026-01-01' FROM generate_series(-1000,101) i WHERE i<>0 ORDER BY i DESC;"""
        )
        for stage, command in [
            ("fresh", ""),
            ("analyzed", "COMMIT; ANALYZE entity_relations;"),
            ("vacuumed", "VACUUM (ANALYZE) entity_relations;"),
            (
                "dirty",
                "UPDATE entity_relations SET updated_at='2026-01-02' WHERE from_id=md5('branch0')::uuid AND get_byte(uuid_send(to_id),0)<8; ANALYZE entity_relations;",
            ),
        ]:
            sql.append(command)
            queries = {}
            for mask in range(16):
                proj = "from_id,to_id" if mask & 1 else "to_id"
                cond = (
                    "ANY(ARRAY[md5('branch0')::uuid])"
                    if mask & 2
                    else "md5('branch0')::uuid"
                )
                order = " ORDER BY from_id,to_id" if mask & 4 else ""
                limit = " LIMIT 4097" if mask & 8 else ""
                queries[mask] = (
                    f"SELECT {proj} FROM entity_relations WHERE from_entity_type='Branch' AND to_entity_type='Product' AND from_id={cond}{order}{limit};"
                )
            for i in range(33):
                for mask in rng.sample(list(queries), 16):
                    keys.append((version, stage, mask, i))
                    sql.append(
                        "EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON) "
                        + queries[mask]
                    )
        sql.append("DROP TABLE entity_relations;")
    return sql, keys


def measure(sql):
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    with tempfile.TemporaryDirectory(prefix="relix-sql-", dir="/tmp") as tmp:
        data = tmp + "/pg"
        guard = rf"""\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_setting('data_directory') IS DISTINCT FROM '{data}'
    OR current_setting('unix_socket_directories') IS DISTINCT FROM '{tmp}'
    OR current_setting('listen_addresses') IS DISTINCT FROM ''
    OR inet_server_addr() IS NOT NULL THEN
   RAISE EXCEPTION 'Expected isolated profiling cluster';
 END IF;
END
$guard$;
"""
        script = guard + "\n".join(sql) + "\n"
        with open("profile.sql", "x") as out:
            out.write(script)
        sp.run(
            ["initdb", "-D", data, "-A", "trust", "--no-locale", "-E", "UTF8"],
            env=env,
            check=True,
            stdout=sp.DEVNULL,
        )
        sp.run(
            [
                "pg_ctl",
                "-D",
                data,
                "-l",
                tmp + "/log",
                "-o",
                f"-k {tmp} -c listen_addresses='' -c autovacuum=off",
                "-w",
                "start",
            ],
            env=env,
            check=True,
        )
        try:
            return sp.check_output(
                ["psql", "-XAtq", "-h", tmp, "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
                input=script,
                env=env,
                text=True,
            )
        finally:
            sp.run(
                ["pg_ctl", "-D", data, "-m", "fast", "-w", "stop"], env=env, check=True
            )


def save_results(result, keys):
    decoder = json.JSONDecoder()
    pos = 0
    groups = {}
    with open("raw-plans.jsonl", "x") as f:
        for v, s, m, i in keys:
            while result[pos].isspace():
                pos += 1
            a, pos = decoder.raw_decode(result, pos)
            p = a[0]
            print(json.dumps([v, s, m, i, p]), file=f)
            if i >= 3:
                groups.setdefault((v, s, m), []).append(p)
    with open("sql-summary.csv", "x") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(
            [
                "schema",
                "stage",
                "mask",
                "path",
                "index",
                "estimate",
                "actual",
                "hits",
                "heap_fetches",
                "p50_ms",
                "p95_ms",
            ]
        )
        for k, g in sorted(groups.items()):
            q = g[0]["Plan"]
            leaf = q
            path = [q["Node Type"]]
            while leaf.get("Plans"):
                leaf = leaf["Plans"][0]
                path.append(leaf["Node Type"])
            t = sorted(a["Execution Time"] for a in g)
            w.writerow(
                [
                    *k,
                    "/".join(path),
                    leaf.get("Index Name", ""),
                    q["Plan Rows"],
                    q["Actual Rows"],
                    q["Shared Hit Blocks"],
                    leaf.get("Heap Fetches", ""),
                    round(st.median(t), 5),
                    t[28],
                ]
            )


if __name__ == "__main__":
    for name in ["sql-summary.csv", "profile.sql", "raw-plans.jsonl"]:
        if Path(name).exists():
            raise SystemExit(f"{name} already exists. Run from a fresh directory.")
    sql, keys = build_queries()
    save_results(measure(sql), keys)
