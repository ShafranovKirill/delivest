"""Run the catalog relation upgrade contract in an isolated CI test database.

This script is intentionally not called by local tooling. MIX_TEST_PARTITION must
name its private CI database; it never touches the shared delivest_test database.
"""

import os
import subprocess
import time


DB = "delivest_test_entity_relations_upgrade"
OLD = "20261230120000"
BRANCH = "10000000-0000-0000-0000-000000000001"
ARCHIVED_BRANCH = "10000000-0000-0000-0000-000000000002"
PRODUCT = "20000000-0000-0000-0000-000000000001"
ARCHIVED_PRODUCT = "20000000-0000-0000-0000-000000000002"
CATEGORY = "30000000-0000-0000-0000-000000000001"
STOCK = "40000000-0000-0000-0000-000000000001"
MEDIA = "50000000-0000-0000-0000-000000000001"
BAD = "60000000-0000-0000-0000-000000000001"


def command(*args, expected=0):
    result = subprocess.run(args, text=True, capture_output=True, check=False)
    if (result.returncode == 0) != (expected == 0):
        raise AssertionError(f"{args!r}: {result.stdout}\n{result.stderr}")
    return result.stdout + result.stderr


def sql(statement, expected=0):
    return command("psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", statement, expected=expected)


def must_fail(statement, marker):
    output = sql(statement, expected=1)
    if marker not in output:
        raise AssertionError(f"Expected {marker!r}: {output}")


def count(where="true"):
    return int(sql(f"SELECT count(*) FROM entity_relations WHERE {where}").strip())


def relation(branch, kind, target, payload="{}", relation_id=None):
    row_id = relation_id or "gen_random_uuid()"
    return ("INSERT INTO entity_relations "
            "(id,from_entity_type,from_id,to_entity_type,to_id,payload,inserted_at,updated_at) "
            f"VALUES ({row_id if relation_id is None else repr(row_id)},"
            f"'Branch','{branch}','{kind}','{target}','{payload}'::jsonb,now(),now())")


def seed_bulk():
    """Include 2,000 valid historical rows in the measured schema rewrite."""
    sql("INSERT INTO branches (id,name,slug,code,inserted_at,updated_at) "
        "SELECT md5('relation-branch-' || n)::uuid, 'CI bulk branch ' || n, "
        "'ci-bulk-branch-' || n, 'B' || n, now(), now() "
        "FROM generate_series(1,1000) n")
    sql("INSERT INTO products (id,name,price,inserted_at,updated_at) "
        "SELECT md5('relation-product-' || n)::uuid, 'CI bulk product ' || n, 100, now(), now() "
        "FROM generate_series(1,1000) n")
    sql(f"INSERT INTO entity_relations "
        "(id,from_entity_type,from_id,to_entity_type,to_id,payload,inserted_at,updated_at) "
        f"SELECT gen_random_uuid(),'Branch','{BRANCH}','Product',"
        "md5('relation-product-' || n)::uuid,'{}'::jsonb,now(),now() "
        "FROM generate_series(1,1000) n")
    sql("INSERT INTO entity_relations "
        "(id,from_entity_type,from_id,to_entity_type,to_id,payload,inserted_at,updated_at) "
        f"SELECT gen_random_uuid(),'Branch',md5('relation-branch-' || n)::uuid,'Product','{PRODUCT}',"
        "'{}'::jsonb,now(),now() FROM generate_series(1,1000) n")


def measure_plans():
    """Print actual CI plans on a disposable, two-direction 1,000-row fixture."""
    sql("ANALYZE branches; ANALYZE products; ANALYZE entity_relations")
    plans = {
        "source_branch": f"SELECT * FROM entity_relations WHERE from_entity_type='Branch' AND from_id='{BRANCH}'",
        "target_product": f"SELECT * FROM entity_relations WHERE to_entity_type='Product' AND to_id='{PRODUCT}'",
        "bulk_source": "SELECT from_id,count(*) FROM entity_relations WHERE from_entity_type='Branch' GROUP BY from_id",
        "bulk_target": "SELECT to_id,count(*) FROM entity_relations WHERE to_entity_type='Product' GROUP BY to_id",
        "fk_branch": f"SELECT id FROM entity_relations WHERE source_branch_id='{BRANCH}'",
        "fk_product": f"SELECT id FROM entity_relations WHERE product_id='{PRODUCT}'",
        "fk_category": f"SELECT id FROM entity_relations WHERE category_id='{CATEGORY}'",
        "fk_stock": f"SELECT id FROM entity_relations WHERE stock_id='{STOCK}'",
        "lock_one_product": f"SELECT id FROM products WHERE id='{PRODUCT}' FOR UPDATE",
        "lock_bulk_products": "SELECT id FROM products WHERE name LIKE 'CI bulk product %' FOR UPDATE",
        "cascade_branch": f"DELETE FROM branches WHERE id='{BRANCH}'",
        "cascade_product": f"DELETE FROM products WHERE id='{PRODUCT}'",
        "cascade_category": f"DELETE FROM categories WHERE id='{CATEGORY}'",
        "cascade_stock": f"DELETE FROM stocks WHERE id='{STOCK}'",
    }
    for label, query in plans.items():
        # Roll back EXPLAIN ANALYZE's real DELETE and all cascading effects.
        statement = (f"BEGIN; EXPLAIN (ANALYZE, BUFFERS) {query}; ROLLBACK" if label.startswith(("cascade_", "lock_"))
                     else f"EXPLAIN (ANALYZE, BUFFERS) {query}")
        print(f"CI plan {label}:\n{sql(statement)}", flush=True)
    assert count(f"from_id='{BRANCH}'") == 1004
    assert count(f"to_id='{PRODUCT}'") == 1002


def main():
    if os.environ.get("MIX_TEST_PARTITION") != "_entity_relations_upgrade" or os.environ.get("PGDATABASE") != DB:
        raise SystemExit("Refusing non-isolated database")
    command("mix", "ecto.create", "--quiet")
    command("mix", "ecto.migrate", "--quiet", "--to", OLD)
    sql(f"INSERT INTO branches (id,name,slug,code,inserted_at,updated_at) VALUES "
        f"('{BRANCH}','CI branch','ci-relation-branch','CIR',now(),now()),"
        f"('{ARCHIVED_BRANCH}','CI archived','ci-relation-archived','CIA',now(),now())")
    sql(f"INSERT INTO categories (id,name,\"order\",inserted_at,updated_at) VALUES "
        f"('{CATEGORY}','CI category',1,now(),now())")
    sql(f"INSERT INTO products (id,name,price,inserted_at,updated_at,deleted_at) VALUES "
        f"('{PRODUCT}','CI product',100,now(),now(),NULL),"
        f"('{ARCHIVED_PRODUCT}','CI archived',100,now(),now(),now())")
    sql(f"INSERT INTO media_files (id,bucket,key,original_name,mime_type,size,context,owner_id,is_private,inserted_at,updated_at) "
        f"VALUES ('{MEDIA}','ci','relation','ci.png','image/png',1,'stock','{BRANCH}',false,now(),now())")
    sql(f"INSERT INTO stocks (id,media_id,\"order\",inserted_at,updated_at) "
        f"VALUES ('{STOCK}','{MEDIA}',1,now(),now())")
    sql(relation(BRANCH, "Product", PRODUCT, '{"ci":true}'))
    sql(relation(BRANCH, "Category", CATEGORY))
    sql(relation(BRANCH, "Stock", STOCK))
    sql(relation(BRANCH, "Product", ARCHIVED_PRODUCT))
    sql(f"UPDATE branches SET deleted_at=now() WHERE id='{ARCHIVED_BRANCH}'")
    sql(relation(ARCHIVED_BRANCH, "Product", PRODUCT))
    sql(f"INSERT INTO entity_relations (id,from_entity_type,from_id,to_entity_type,to_id,payload,inserted_at,updated_at) "
        f"VALUES ('{BAD}','Branch','{BRANCH}','Unknown','{PRODUCT}', '{{}}',now(),now())")
    output = command("mix", "ecto.migrate", "--quiet", expected=1)
    if "structurally invalid historical rows" not in output:
        raise AssertionError(output)
    assert count() == 6, "failed upgrade modified historical rows"
    sql(f"DELETE FROM entity_relations WHERE id='{BAD}'")
    seed_bulk()
    migration_started = time.monotonic()
    command("mix", "ecto.migrate", "--quiet")
    print(f"CI clean-history migration seconds: {time.monotonic() - migration_started:.3f}", flush=True)
    assert count() == 2005, "valid or archived historical rows lost"
    assert "true" in sql(f"SELECT payload->>'ci' FROM entity_relations WHERE to_id='{PRODUCT}' AND from_id='{BRANCH}'")
    # Existing writers still issue the original four-column conflict target.
    sql(relation(BRANCH, "Product", PRODUCT, '{"ci":false}') +
        " ON CONFLICT (from_entity_type,from_id,to_entity_type,to_id) "
        "DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at")
    assert count() == 2005

    measure_plans()
    # The bulk fixture served its purpose; remove it before exact-count assertions.
    sql("DELETE FROM entity_relations WHERE "
        "from_id IN (SELECT md5('relation-branch-' || n)::uuid FROM generate_series(1,1000) n) "
        "OR to_id IN (SELECT md5('relation-product-' || n)::uuid FROM generate_series(1,1000) n)")
    sql("DELETE FROM branches WHERE slug LIKE 'ci-bulk-branch-%'")
    sql("DELETE FROM products WHERE name LIKE 'CI bulk product %'")
    assert count() == 5
    assert "false" in sql(f"SELECT payload->>'ci' FROM entity_relations WHERE to_id='{PRODUCT}' AND from_id='{BRANCH}'")
    sql(f"INSERT INTO categories (id,name,\"order\",inserted_at,updated_at) "
        f"VALUES ('{PRODUCT}','CI same UUID',2,now(),now())")
    sql(relation(BRANCH, "Category", PRODUCT))
    assert count(f"to_id='{PRODUCT}'") == 3
    sql(f"DELETE FROM categories WHERE id='{PRODUCT}'")
    assert count(f"to_id='{PRODUCT}' AND to_entity_type='Category'") == 0
    assert count(f"to_id='{PRODUCT}' AND to_entity_type='Product'") == 2

    must_fail(relation(BRANCH, "Unknown", PRODUCT), "entity_relations_catalog_pair_check")
    must_fail(relation(BRANCH, "Product", "90000000-0000-0000-0000-000000000001"), "cannot attach absent")
    must_fail(relation("90000000-0000-0000-0000-000000000002", "Product", PRODUCT), "cannot attach absent")
    must_fail(relation(BRANCH, "Product", ARCHIVED_PRODUCT), "archived Product")
    must_fail(relation(ARCHIVED_BRANCH, "Category", CATEGORY), "archived Branch")
    must_fail(relation(BRANCH, "Category", CATEGORY, "[]"), "entity_relations_payload_object_check")
    must_fail(f"UPDATE entity_relations SET payload='[]'::jsonb WHERE to_id='{STOCK}'", "entity_relations_payload_object_check")
    must_fail(f"UPDATE entity_relations SET payload=NULL WHERE to_id='{STOCK}'", "entity_relations_payload_object_check")
    must_fail(f"UPDATE entity_relations SET to_entity_type='Unknown' WHERE to_id='{STOCK}'", "entity_relations_catalog_pair_check")
    must_fail(f"UPDATE entity_relations SET to_id='90000000-0000-0000-0000-000000000003' WHERE to_id='{STOCK}'", "cannot attach absent")
    must_fail(f"UPDATE entity_relations SET from_entity_type='Product' WHERE to_id='{STOCK}'", "entity_relations_catalog_pair_check")
    must_fail(f"UPDATE entity_relations SET from_id='90000000-0000-0000-0000-000000000002' WHERE to_id='{STOCK}'", "cannot attach absent")
    must_fail(f"UPDATE products SET id=gen_random_uuid() WHERE id='{PRODUCT}'", "entity_relations_product_fkey")
    must_fail(f"UPDATE branches SET id=gen_random_uuid() WHERE id='{BRANCH}'", "entity_relations_branch_fkey")
    constraints = sql("SELECT count(*) FROM pg_constraint WHERE conrelid='entity_relations'::regclass "
                      "AND conname = ANY(ARRAY['entity_relations_catalog_pair_check',"
                      "'entity_relations_payload_object_check','entity_relations_branch_fkey',"
                      "'entity_relations_product_fkey','entity_relations_category_fkey',"
                      "'entity_relations_stock_fkey']) AND convalidated")
    assert constraints.strip() == "6", constraints
    assert count() == 5

    # A failed statement inside a transaction must roll back prior changes.
    must_fail(f"BEGIN; DELETE FROM categories WHERE id='{CATEGORY}'; "
              + relation(BRANCH, "Unknown", PRODUCT) + "; COMMIT", "entity_relations_catalog_pair_check")
    assert count(f"to_id='{CATEGORY}'") == 1
    sql(f"DELETE FROM categories WHERE id='{CATEGORY}'")
    assert count(f"to_id='{CATEGORY}'") == 0 and count() == 4
    sql(f"DELETE FROM stocks WHERE id='{STOCK}'")
    assert count(f"to_id='{STOCK}'") == 0 and count() == 3
    sql(f"DELETE FROM branches WHERE id='{ARCHIVED_BRANCH}'")
    assert count(f"from_id='{ARCHIVED_BRANCH}'") == 0 and count() == 2
    sql(f"DELETE FROM products WHERE id='{ARCHIVED_PRODUCT}'")
    assert count(f"to_id='{ARCHIVED_PRODUCT}'") == 0 and count() == 1
    sql(f"DELETE FROM products WHERE id='{PRODUCT}'")
    assert count() == 0

    # Prove both transaction orders under PostgreSQL row/FK locking. The
    # blocked second writer is observed through pg_blocking_pids, then released.
    for first_delete in (True, False):
        target = "70000000-0000-0000-0000-000000000001" if first_delete else "70000000-0000-0000-0000-000000000002"
        sql(f"INSERT INTO categories (id,name,\"order\",inserted_at,updated_at) "
            f"VALUES ('{target}','CI race',1,now(),now())")
        first_sql = f"DELETE FROM categories WHERE id='{target}'" if first_delete else relation(BRANCH, "Category", target)
        second_sql = relation(BRANCH, "Category", target) if first_delete else f"DELETE FROM categories WHERE id='{target}'"
        a = subprocess.Popen(["psql", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"],
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             text=True, bufsize=1)
        a.stdin.write(f"BEGIN; {first_sql}; SELECT pg_backend_pid();\n")
        a.stdin.flush()
        pid = int(a.stdout.readline().strip())
        b = subprocess.Popen(["psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", second_sql], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        blocked = False
        wait_started = time.monotonic()
        lock_snapshot = ""
        for _ in range(50):
            if sql(f"SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname=current_database() "
                   f"AND {pid}=ANY(pg_blocking_pids(pid)))").strip() == "t":
                blocked = True
                lock_snapshot = sql("SELECT mode || ':' || count(*) FROM pg_locks "
                                    "WHERE pid IN (SELECT pid FROM pg_stat_activity "
                                    f"WHERE datname=current_database() AND {pid}=ANY(pg_blocking_pids(pid))) "
                                    "GROUP BY mode ORDER BY mode").strip()
                break
            time.sleep(0.1)
        a.stdin.write("COMMIT;\n")
        a.stdin.flush()
        out_a, err_a = a.communicate(timeout=10)
        out_b, err_b = b.communicate(timeout=10)
        print(f"CI race first_delete={first_delete} observed_wait_seconds={time.monotonic() - wait_started:.3f} "
              f"blocked_writer_locks={lock_snapshot}", flush=True)
        if not blocked or a.returncode != 0 or (b.returncode == 0) == first_delete:
            raise AssertionError(f"race blocked={blocked} first={first_delete}: {out_a} {err_a} / {out_b} {err_b}")
        if first_delete and "cannot attach absent or archived Category" not in err_b:
            raise AssertionError(f"Expected deleted target rejection: {err_b}")
        assert count(f"to_id='{target}'") == 0
    print("Entity relation upgrade and direct SQL contract passed")


if __name__ == "__main__":
    main()
