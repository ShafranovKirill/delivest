-- Entity relation audit: aggregates only, no UUID or payload values.
-- Stock means banner. Run with psql -X -v ON_ERROR_STOP=1 -A -t -F '|'.
-- Use one session; REPEATABLE READ keeps every section on the same snapshot.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '2min';
SET LOCAL lock_timeout = '3s';
SET LOCAL idle_in_transaction_session_timeout = '3min';

-- Все наблюдаемые пары типов, включая неожиданные.
SELECT 'pairs' AS section, from_entity_type, to_entity_type, count(*) AS rows_count,
 count(DISTINCT from_id) AS distinct_from_ids, count(DISTINCT to_id) AS distinct_to_ids,
 count(*) FILTER (WHERE from_id IS NULL) AS null_from_ids,
 count(*) FILTER (WHERE to_id IS NULL) AS null_to_ids,
 CASE WHEN (from_entity_type='Branch' AND to_entity_type IN ('Product','Category','Stock'))
 OR (from_entity_type='Segment' AND to_entity_type IN ('Branch','Client'))
 OR (from_entity_type='MarketingPolicy' AND to_entity_type IN ('Branch','Client','Segment'))
 OR (from_entity_type='Product' AND to_entity_type='Branch')
 THEN 'expected' ELSE 'other_pair' END AS pair_class
FROM entity_relations GROUP BY from_entity_type,to_entity_type ORDER BY rows_count DESC,from_entity_type,to_entity_type;

-- Отсутствующие записи и мягко удалённые филиалы/товары отдельно.
-- Неизвестный тип не считается отсутствующей записью.
WITH checked AS (
 SELECT er.from_entity_type,er.to_entity_type,
 CASE er.from_entity_type WHEN 'Branch' THEN fb.id IS NOT NULL WHEN 'Product' THEN fp.id IS NOT NULL
 WHEN 'Category' THEN fc.id IS NOT NULL WHEN 'Stock' THEN fs.id IS NOT NULL
 WHEN 'Segment' THEN fseg.id IS NOT NULL WHEN 'MarketingPolicy' THEN fpol.id IS NOT NULL
 WHEN 'Client' THEN fcli.id IS NOT NULL ELSE NULL END AS from_exists,
 CASE er.to_entity_type WHEN 'Branch' THEN tb.id IS NOT NULL WHEN 'Product' THEN tp.id IS NOT NULL
 WHEN 'Category' THEN tc.id IS NOT NULL WHEN 'Stock' THEN ts.id IS NOT NULL
 WHEN 'Segment' THEN tseg.id IS NOT NULL WHEN 'MarketingPolicy' THEN tpol.id IS NOT NULL
 WHEN 'Client' THEN tcli.id IS NOT NULL ELSE NULL END AS to_exists,
 CASE er.from_entity_type WHEN 'Branch' THEN fb.deleted_at IS NOT NULL
 WHEN 'Product' THEN fp.deleted_at IS NOT NULL ELSE FALSE END AS from_deleted,
 CASE er.to_entity_type WHEN 'Branch' THEN tb.deleted_at IS NOT NULL
 WHEN 'Product' THEN tp.deleted_at IS NOT NULL ELSE FALSE END AS to_deleted
 FROM entity_relations er
 LEFT JOIN branches fb ON er.from_entity_type='Branch' AND fb.id=er.from_id
 LEFT JOIN products fp ON er.from_entity_type='Product' AND fp.id=er.from_id
 LEFT JOIN categories fc ON er.from_entity_type='Category' AND fc.id=er.from_id
 LEFT JOIN stocks fs ON er.from_entity_type='Stock' AND fs.id=er.from_id
 LEFT JOIN segments fseg ON er.from_entity_type='Segment' AND fseg.id=er.from_id
 LEFT JOIN marketing_policies fpol ON er.from_entity_type='MarketingPolicy' AND fpol.id=er.from_id
 LEFT JOIN clients fcli ON er.from_entity_type='Client' AND fcli.id=er.from_id
 LEFT JOIN branches tb ON er.to_entity_type='Branch' AND tb.id=er.to_id
 LEFT JOIN products tp ON er.to_entity_type='Product' AND tp.id=er.to_id
 LEFT JOIN categories tc ON er.to_entity_type='Category' AND tc.id=er.to_id
 LEFT JOIN stocks ts ON er.to_entity_type='Stock' AND ts.id=er.to_id
 LEFT JOIN segments tseg ON er.to_entity_type='Segment' AND tseg.id=er.to_id
 LEFT JOIN marketing_policies tpol ON er.to_entity_type='MarketingPolicy' AND tpol.id=er.to_id
 LEFT JOIN clients tcli ON er.to_entity_type='Client' AND tcli.id=er.to_id
)
SELECT 'integrity' AS section,from_entity_type,to_entity_type,count(*) AS rows_count,
 count(*) FILTER (WHERE from_exists IS NULL) AS unknown_from_type,
 count(*) FILTER (WHERE to_exists IS NULL) AS unknown_to_type,
 count(*) FILTER (WHERE from_exists IS FALSE) AS missing_from_record,
 count(*) FILTER (WHERE to_exists IS FALSE) AS missing_to_record,
 count(*) FILTER (WHERE from_deleted) AS soft_deleted_from_record,
 count(*) FILTER (WHERE to_deleted) AS soft_deleted_to_record
FROM checked GROUP BY from_entity_type,to_entity_type ORDER BY rows_count DESC,from_entity_type,to_entity_type;

-- Повтор одинаковой направленной связи; payload в ключ не входит.
WITH repeated AS (
 SELECT from_entity_type,from_id,to_entity_type,to_id,count(*) AS copies
 FROM entity_relations GROUP BY 1,2,3,4 HAVING count(*)>1
)
SELECT 'duplicates' AS section,from_entity_type,to_entity_type,count(*) AS repeated_pairs,sum(copies-1) AS excess_rows
FROM repeated GROUP BY from_entity_type,to_entity_type ORDER BY excess_rows DESC,from_entity_type,to_entity_type;

-- Баннеры в нескольких филиалах. Считаются существующие филиалы и баннеры.
WITH per_banner AS (
 SELECT er.to_id,count(DISTINCT er.from_id) AS branch_count,
 count(DISTINCT er.from_id) FILTER (WHERE b.deleted_at IS NULL) AS active_branch_count,
 count(DISTINCT er.from_id) FILTER (WHERE b.deleted_at IS NOT NULL) AS deleted_branch_count
 FROM entity_relations er JOIN stocks s ON s.id=er.to_id JOIN branches b ON b.id=er.from_id
 WHERE er.from_entity_type='Branch' AND er.to_entity_type='Stock' GROUP BY er.to_id
)
SELECT 'shared_stocks' AS section,count(*) AS linked_banners,
 count(*) FILTER (WHERE branch_count>1) AS banners_multiple_branches,
 count(*) FILTER (WHERE active_branch_count>1) AS banners_multiple_active_branches,
 count(*) FILTER (WHERE deleted_branch_count>0) AS banners_with_deleted_branch,
 max(branch_count) AS max_branches_per_banner FROM per_banner;

-- Записи без связи с филиалом. Мягко удалённые товары показаны отдельно.
-- without_live_branch также считает записи, связанные только с удалённым/отсутствующим филиалом.
SELECT 'coverage' AS section,'Stock' AS entity_type,count(*) AS total_records,
 count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM entity_relations er
 WHERE er.from_entity_type='Branch' AND er.to_entity_type='Stock' AND er.to_id=s.id)) AS without_branch,
 count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM entity_relations er JOIN branches b ON b.id=er.from_id
 WHERE er.from_entity_type='Branch' AND er.to_entity_type='Stock' AND er.to_id=s.id AND b.deleted_at IS NULL)) AS without_live_branch,
 NULL::bigint AS active_without_branch,NULL::bigint AS deleted_without_branch FROM stocks s
UNION ALL
SELECT 'coverage','Product',count(*),
 count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM entity_relations er
 WHERE er.from_entity_type='Branch' AND er.to_entity_type='Product' AND er.to_id=p.id)),
 count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM entity_relations er JOIN branches b ON b.id=er.from_id
 WHERE er.from_entity_type='Branch' AND er.to_entity_type='Product' AND er.to_id=p.id AND b.deleted_at IS NULL)),
 count(*) FILTER (WHERE p.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM entity_relations er
 WHERE er.from_entity_type='Branch' AND er.to_entity_type='Product' AND er.to_id=p.id)),
 count(*) FILTER (WHERE p.deleted_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM entity_relations er
 WHERE er.from_entity_type='Branch' AND er.to_entity_type='Product' AND er.to_id=p.id)) FROM products p
UNION ALL
SELECT 'coverage','Category',count(*),
 count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM entity_relations er
 WHERE er.from_entity_type='Branch' AND er.to_entity_type='Category' AND er.to_id=c.id)),
 count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM entity_relations er JOIN branches b ON b.id=er.from_id
 WHERE er.from_entity_type='Branch' AND er.to_entity_type='Category' AND er.to_id=c.id AND b.deleted_at IS NULL)),
 NULL::bigint,NULL::bigint FROM categories c ORDER BY entity_type;

-- Баннер с product_id, товар которого не привязан к тому же филиалу.
-- Отсутствующий и мягко удалённый товар учитываются отдельно.
SELECT 'stock_targets' AS section,count(*) AS banner_branch_links,
 count(*) FILTER (WHERE s.product_id IS NULL) AS banner_without_product_id,
 count(*) FILTER (WHERE s.product_id IS NOT NULL AND p.id IS NULL) AS missing_banner_product,
 count(*) FILTER (WHERE p.deleted_at IS NOT NULL) AS deleted_banner_product,
 count(*) FILTER (WHERE p.id IS NOT NULL AND p.deleted_at IS NULL AND NOT EXISTS (
 SELECT 1 FROM entity_relations ep WHERE ep.from_entity_type='Branch' AND ep.from_id=eb.from_id
 AND ep.to_entity_type='Product' AND ep.to_id=s.product_id)) AS active_product_not_linked_to_same_branch,
 count(*) FILTER (WHERE p.deleted_at IS NOT NULL AND NOT EXISTS (
 SELECT 1 FROM entity_relations ep WHERE ep.from_entity_type='Branch' AND ep.from_id=eb.from_id
 AND ep.to_entity_type='Product' AND ep.to_id=s.product_id)) AS deleted_product_not_linked_to_same_branch
FROM entity_relations eb JOIN stocks s ON s.id=eb.to_id
LEFT JOIN products p ON p.id=s.product_id
WHERE eb.from_entity_type='Branch' AND eb.to_entity_type='Stock';

-- Категория товара должна быть доступна в каждом филиале привязки товара.
SELECT 'category_targets' AS section, count(*) AS product_branch_links,
 count(*) FILTER (WHERE p.category_id IS NULL) AS without_category_id,
 count(*) FILTER (WHERE p.category_id IS NOT NULL AND c.id IS NULL) AS missing_category,
 count(*) FILTER (WHERE p.category_id IS NOT NULL AND c.id IS NOT NULL AND p.deleted_at IS NULL
 AND NOT EXISTS (SELECT 1 FROM entity_relations ec WHERE ec.from_entity_type='Branch'
 AND ec.from_id=ep.from_id AND ec.to_entity_type='Category' AND ec.to_id=p.category_id)) AS active_product_category_not_linked_to_same_branch,
 count(*) FILTER (WHERE p.category_id IS NOT NULL AND c.id IS NOT NULL AND p.deleted_at IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM entity_relations ec WHERE ec.from_entity_type='Branch'
 AND ec.from_id=ep.from_id AND ec.to_entity_type='Category' AND ec.to_id=p.category_id)) AS deleted_product_category_not_linked_to_same_branch
FROM entity_relations ep JOIN products p ON p.id=ep.to_id
LEFT JOIN categories c ON c.id=p.category_id
WHERE ep.from_entity_type='Branch' AND ep.to_entity_type='Product';

-- Обратная сторона: категория видна в живом филиале, а её товар там не привязан.
SELECT 'category_contents' AS section, count(*) AS category_branch_product_candidates,
 count(*) FILTER (WHERE p.deleted_at IS NULL AND NOT EXISTS (
 SELECT 1 FROM entity_relations ep WHERE ep.from_entity_type='Branch'
 AND ep.from_id=ec.from_id AND ep.to_entity_type='Product' AND ep.to_id=p.id)) AS active_product_not_linked_to_category_branch,
 count(*) FILTER (WHERE p.deleted_at IS NOT NULL AND NOT EXISTS (
 SELECT 1 FROM entity_relations ep WHERE ep.from_entity_type='Branch'
 AND ep.from_id=ec.from_id AND ep.to_entity_type='Product' AND ep.to_id=p.id)) AS deleted_product_not_linked_to_category_branch
FROM entity_relations ec JOIN branches b ON b.id=ec.from_id AND b.deleted_at IS NULL
JOIN categories c ON c.id=ec.to_id JOIN products p ON p.category_id=c.id
WHERE ec.from_entity_type='Branch' AND ec.to_entity_type='Category';

-- Форма payload: тип, число верхнеуровневых полей/элементов, размер.
-- Ключи и значения payload не выводятся. SQL NULL и JSON null различаются.
WITH shaped AS (
 SELECT from_entity_type,to_entity_type,
 CASE WHEN payload IS NULL THEN 'sql_null' ELSE jsonb_typeof(payload) END AS payload_type,
 CASE WHEN jsonb_typeof(payload)='object' THEN (SELECT count(*) FROM jsonb_object_keys(payload))
 WHEN jsonb_typeof(payload)='array' THEN jsonb_array_length(payload) ELSE NULL END AS top_level_members,
 CASE WHEN payload IS NULL THEN 'sql_null' WHEN pg_column_size(payload)<=64 THEN '1-64 bytes'
 WHEN pg_column_size(payload)<=256 THEN '65-256 bytes'
 WHEN pg_column_size(payload)<=1024 THEN '257-1024 bytes' ELSE 'over 1024 bytes' END AS size_band
 FROM entity_relations
)
SELECT 'payload' AS section,from_entity_type,to_entity_type,payload_type,top_level_members,size_band,count(*) AS rows_count
FROM shaped GROUP BY from_entity_type,to_entity_type,payload_type,top_level_members,size_band
ORDER BY from_entity_type,to_entity_type,rows_count DESC,payload_type,top_level_members,size_band;
ROLLBACK;
