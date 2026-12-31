-- Isolated CI schema. Deliberately omits constraints to represent historical corruption.
CREATE SCHEMA entity_relation_audit_fixture;
SET search_path TO entity_relation_audit_fixture;
CREATE FUNCTION uid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
CREATE TABLE branches (id uuid PRIMARY KEY, deleted_at timestamp);
CREATE TABLE categories (id uuid PRIMARY KEY);
CREATE TABLE products (id uuid PRIMARY KEY, category_id uuid, deleted_at timestamp);
CREATE TABLE stocks (id uuid PRIMARY KEY, product_id uuid);
CREATE TABLE segments (id uuid PRIMARY KEY);
CREATE TABLE marketing_policies (id uuid PRIMARY KEY);
CREATE TABLE clients (id uuid PRIMARY KEY);
CREATE TABLE entity_relations (
  from_entity_type text NOT NULL, from_id uuid NOT NULL,
  to_entity_type text NOT NULL, to_id uuid NOT NULL, payload jsonb
);
INSERT INTO branches VALUES (uid(1), NULL), (uid(2), NULL), (uid(3), now());
INSERT INTO categories VALUES (uid(21)), (uid(22)), (uid(23));
INSERT INTO products VALUES
  (uid(11), uid(21), NULL), (uid(12), uid(21), NULL),
  (uid(13), uid(21), now()), (uid(14), NULL, NULL),
  (uid(15), uid(21), NULL), (uid(16), uid(23), NULL),
  (uid(17), uid(99), NULL);
INSERT INTO stocks VALUES
  (uid(31), uid(11)), (uid(32), uid(15)), (uid(33), uid(13)),
  (uid(34), uid(99)), (uid(35), NULL), (uid(36), uid(16)), (uid(37), NULL);
INSERT INTO segments VALUES (uid(41));
INSERT INTO marketing_policies VALUES (uid(51));
INSERT INTO clients VALUES (uid(61));
INSERT INTO entity_relations VALUES
  ('Branch', uid(1), 'Product', uid(11), '{}'::jsonb),
  ('Branch', uid(1), 'Product', uid(11), NULL), -- historical duplicate
  ('Branch', uid(2), 'Product', uid(11), 'null'::jsonb),
  ('Branch', uid(1), 'Product', uid(12), '[1]'::jsonb),
  ('Branch', uid(1), 'Product', uid(13), '{"x":1}'::jsonb),
  ('Branch', uid(2), 'Product', uid(15), 'true'::jsonb),
  ('Branch', uid(3), 'Product', uid(16), '{}'::jsonb),
  ('Branch', uid(2), 'Product', uid(17), '{}'::jsonb),
  ('Branch', uid(1), 'Product', uid(98), '{}'::jsonb), -- missing product
  ('Branch', uid(1), 'Category', uid(21), '{}'::jsonb),
  ('Branch', uid(2), 'Category', uid(23), '{}'::jsonb),
  ('Branch', uid(4), 'Category', uid(23), '{}'::jsonb), -- missing branch
  ('Branch', uid(1), 'Stock', uid(31), '{}'::jsonb),
  ('Branch', uid(2), 'Stock', uid(31), '{}'::jsonb),
  ('Branch', uid(1), 'Stock', uid(32), '{}'::jsonb),
  ('Branch', uid(2), 'Stock', uid(33), '{}'::jsonb),
  ('Branch', uid(1), 'Stock', uid(34), '{}'::jsonb),
  ('Branch', uid(3), 'Stock', uid(36), '{}'::jsonb),
  ('Branch', uid(2), 'Stock', uid(37), '{}'::jsonb),
  ('Segment', uid(41), 'Branch', uid(1), '{}'::jsonb),
  ('Segment', uid(41), 'Client', uid(61), '{}'::jsonb),
  ('MarketingPolicy', uid(51), 'Branch', uid(1), '{}'::jsonb),
  ('MarketingPolicy', uid(51), 'Client', uid(61), '{}'::jsonb),
  ('MarketingPolicy', uid(51), 'Segment', uid(41), '{}'::jsonb),
  ('Product', uid(11), 'Branch', uid(1), '{"position":1}'::jsonb),
  ('Product', uid(11), 'Stock', uid(31), '{}'::jsonb), -- unexpected pair
  ('Widget', uid(42), 'Product', uid(11), '{}'::jsonb); -- unknown type
