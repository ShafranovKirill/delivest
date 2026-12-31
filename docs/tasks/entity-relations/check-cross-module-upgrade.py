"""Exercise reversible cross-module migration in an isolated CI database."""
import os
import subprocess

if os.getenv('GITHUB_ACTIONS') != 'true' or os.getenv('MIX_ENV') != 'test' or os.getenv('MIX_TEST_PARTITION') != '_cross_module_upgrade' or os.getenv('PGDATABASE') != 'delivest_test_cross_module_upgrade':
    raise SystemExit('Refusing non-isolated database')

def run(*args):
    p = subprocess.run(args, text=True, capture_output=True)
    if p.returncode:
        raise AssertionError(f'{args}: {p.stdout}\n{p.stderr}')
    return p.stdout.strip()

def sql(s):
    return run('psql', '-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', s)

run('mix', 'ecto.create', '--quiet')
run('mix', 'ecto.migrate', '--quiet', '--to', '20261231150100')
ids = {k: f"00000000-0000-0000-0000-{i:012d}" for i, k in enumerate(('branch','product','client','segment','policy','popular'), 1)}
sql(f"INSERT INTO branches (id,name,slug,code,inserted_at,updated_at) VALUES ('{ids['branch']}','CI','ci-cross-relations','CXR',now(),now())")
sql(f"INSERT INTO products (id,name,price,inserted_at,updated_at) VALUES ('{ids['product']}','CI',100,now(),now())")
sql(f"INSERT INTO clients (id,phone,inserted_at,updated_at) VALUES ('{ids['client']}','79990000001',now(),now())")
sql(f"INSERT INTO segments (id,name,kind,scope,inserted_at,updated_at) VALUES ('{ids['segment']}','CI','manual','franchise',now(),now())")
sql(f"INSERT INTO marketing_policies (id,name,segment_id,scope,reward_branch_id,bonus_amount,inactivity_days,reward_ttl_days,message_title,message_body,inserted_at,updated_at) VALUES ('{ids['policy']}','CI','{ids['segment']}','franchise','{ids['branch']}',1,1,1,'CI','CI',now(),now())")
pairs = [('segment_branches','Segment','segment_id','segment','Branch','branch_id','branch'),('segment_manual_members','Segment','segment_id','segment','Client','client_id','client'),('marketing_policy_branches','MarketingPolicy','policy_id','policy','Branch','branch_id','branch'),('marketing_policy_excluded_clients','MarketingPolicy','policy_id','policy','Client','client_id','client'),('marketing_policy_excluded_segments','MarketingPolicy','policy_id','policy','Segment','segment_id','segment'),('popular_products','Product','product_id','product','Branch','branch_id','branch')]
for table, _, source_col, source, _, target_col, target in pairs:
    extras = 'id,position,inserted_at,updated_at,' if table == 'popular_products' else 'inserted_at,updated_at,' if table == 'segment_manual_members' else ''
    values = f"'{ids['popular']}',7,now(),now()," if table == 'popular_products' else 'now(),now(),' if table == 'segment_manual_members' else ''
    sql(f"INSERT INTO {table} ({extras}{source_col},{target_col}) VALUES ({values}'{ids[source]}','{ids[target]}')")
manual_times = sql("SELECT inserted_at::text || '|' || updated_at::text FROM segment_manual_members")
popular_times = sql("SELECT inserted_at::text || '|' || updated_at::text FROM popular_products")
run('mix', 'ecto.migrate', '--quiet')
for table, source, _, source_key, target, _, target_key in pairs:
    assert sql(f"SELECT count(*) FROM entity_relations WHERE from_entity_type='{source}' AND from_id='{ids[source_key]}' AND to_entity_type='{target}' AND to_id='{ids[target_key]}'") == '1', table
assert sql(f"SELECT payload->>'position' FROM entity_relations WHERE id='{ids['popular']}'") == '7'
for source, target in [('Segment','Branch'),('Segment','Client'),('MarketingPolicy','Branch'),('MarketingPolicy','Client'),('MarketingPolicy','Segment'),('Product','Branch')]:
    assert sql(f"SELECT count(*) FROM entity_relations WHERE from_entity_type='{source}' AND to_entity_type='{target}'") == '1'
sql(f"UPDATE entity_relations SET payload=jsonb_build_object('position',9) WHERE id='{ids['popular']}'")
run('mix', 'ecto.rollback', '--quiet', '--step', '1')
for table in ['segment_branches','segment_manual_members','marketing_policy_branches','marketing_policy_excluded_clients','marketing_policy_excluded_segments','popular_products']:
    assert sql(f"SELECT to_regclass('{table}') IS NOT NULL") == 't'
    assert sql(f"SELECT count(*) FROM {table}") == '1'
assert sql(f"SELECT position FROM popular_products WHERE id='{ids['popular']}'") == '9'
assert sql("SELECT inserted_at::text || '|' || updated_at::text FROM segment_manual_members") == manual_times
assert sql("SELECT inserted_at::text || '|' || updated_at::text FROM popular_products") == popular_times
run('mix', 'ecto.migrate', '--quiet')
assert sql(f"SELECT payload->>'position' FROM entity_relations WHERE id='{ids['popular']}'") == '9'
p = subprocess.run(['psql','-X','-A','-t','-v','ON_ERROR_STOP=1','-c',f"UPDATE entity_relations SET payload='{{}}'::jsonb WHERE id='{ids['popular']}'"],text=True,capture_output=True)
assert p.returncode != 0 and 'entity_relations_cross_module_payload_check' in p.stderr
p = subprocess.run(['psql','-X','-A','-t','-v','ON_ERROR_STOP=1','-c',f"DELETE FROM clients WHERE id='{ids['client']}'"],text=True,capture_output=True)
assert p.returncode != 0 and 'foreign key constraint' in p.stderr
sql(f"DELETE FROM marketing_policies WHERE id='{ids['policy']}'")
sql(f"DELETE FROM clients WHERE id='{ids['client']}'")
assert sql("SELECT count(*) FROM entity_relations WHERE from_entity_type='Segment' AND to_entity_type='Client'") == '0'
sql(f"DELETE FROM branches WHERE id='{ids['branch']}'")
assert sql("SELECT count(*) FROM entity_relations WHERE to_entity_type='Branch'") == '0'
print('Cross-module migration and rollback passed')
