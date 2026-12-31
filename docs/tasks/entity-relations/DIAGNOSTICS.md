# Диагностика связей каталога

`audit.sql` читает `entity_relations`, `branches`, `products`, `categories` и `stocks` в одной транзакции `REPEATABLE READ READ ONLY`. `Stock` означает баннер. Отчёт выводит агрегаты, типы сущностей и форму JSON, без UUID, ключей и значений `payload`. Зафиксируйте SHA приложения и миграций, источник снимка, время снимка, версию PostgreSQL и точное время запуска рядом с сохранённым отчётом. На реальных данных диагностика пока не запускалась.

## Запуск

На согласованном снимке или разрешённой реплике, с ролью только для чтения и доступом к указанным пяти таблицам:

```sh
psql -X -q -v ON_ERROR_STOP=1 -A -t -F '|' -f docs/tasks/entity-relations/audit.sql > entity-relation-audit.tsv
```

Запускать файл целиком в одном подключении. Скрипт сам задаёт изоляцию, read-only, лимиты времени и завершает транзакцию `ROLLBACK`. Перед запуском проверить схему снимка: baseline содержит `branches.deleted_at`, `products.deleted_at`, `products.category_id`, `stocks.product_id` и `entity_relations.payload` как `jsonb`. Вывод `psql` перенаправлен только в локальный ограниченный файл; не публиковать его автоматически. При таймауте или ошибке счётчики неполные, повторить только после оценки нагрузки и индексов. Не складывать результаты разных запусков в один отчёт.

Строки имеют разделитель `|`, первый столбец — секция. Пустое поле означает SQL `NULL` в отчёте. В CI сначала выполняется весь отчёт в delivest_test после штатных миграций, чтобы обнаружить несовместимость со схемой. Затем минимальная фикстура `audit-fixture.sql` запускается в собственной схеме без уникального индекса и некоторых FK, чтобы проверить детектирование исторических дублей и оборванных ссылок. В штатной схеме уникальная четвёрка и FK `stocks.product_id` блокируют часть этих примеров. CI запускает `assert-audit.py` над выводом именно `audit.sql`; локально проверку не запускать. До разрешённого push фактический CI статус — не запущен.

Порядок полей после названия секции:

| Секция | Поля |
|---|---|
| `pairs` | from type, to type, rows, distinct from IDs, distinct to IDs, null from IDs, null to IDs, pair class |
| `integrity` | from type, to type, rows, unknown from type, unknown to type, missing from record, missing to record, soft deleted from, soft deleted to |
| `duplicates` | from type, to type, repeated pairs, excess rows |
| `shared_stocks` | linked banners, multiple branches, multiple active branches, at least one deleted branch, maximum branches per banner |
| `coverage` | entity type, total records, without any branch link, without live branch link, active without any link, deleted without any link |
| `stock_targets` | banner branch links, no product ID, missing product, deleted product, active product without same branch link, deleted product without same branch link |
| `category_targets` | product branch links, no category ID, missing category, active product category without same branch link, deleted product category without same branch link |
| `category_contents` | category branch product candidates, active product without same branch link, deleted product without same branch link |
| `payload` | from type, to type, JSON type, top-level member count, byte size band, rows |

В stock_targets и category_targets каждая строка связи учитывается независимо, включая дубли и ссылки на удалённый или отсутствующий филиал. Требуется существование самого баннера или товара соответственно. В category_contents участвуют только существующие живые филиалы. Для общей картины сверяйте эти числа с integrity и duplicates.

Счётчики разных секций и внутри секции могут пересекаться. Например, мягко удалённый товар без связи со своим филиалом входит и в `stock_targets.deleted_banner_product`, и в `stock_targets.deleted_product_not_linked_to_same_branch`; `coverage.without_live_branch` включает `coverage.without_branch`. Не складывать такие колонки как независимые классы.

## Чтение результата

| Секция | Смысл и действие |
|---|---|
| `pairs` | Все направленные пары типов; `other_pair` требует выяснения происхождения до ограничения типов. |
| `integrity` | `unknown_*_type` — тип не сопоставлен ни с одной из четырёх таблиц, не считать его отсутствующей записью. `missing_*_record` — известный тип с отсутствующим UUID, требует точечной проверки источника. `soft_deleted_*` учитывается отдельно и сам по себе не доказывает ошибку. |
| `duplicates` | Число повторённых четвёрок и избыточных строк. Ненулевое значение на актуальной схеме означает расхождение с уникальным индексом или данными снимка; не удалять автоматически. |
| `shared_stocks` | Число баннеров с несколькими связями, в том числе с несколькими живыми филиалами. Множественная привязка допустима; она выявляет опасность выбора первой связи. |
| `coverage` | `without_branch` — ни одной направленной связи. `without_live_branch` дополнительно включает связи только с удалённым либо отсутствующим филиалом. Ноль связей допускается; `Product` отдельно различает живые и мягко удалённые записи без связи. |
| `stock_targets` | Для каждой связи филиал→баннер проверен `stocks.product_id`: пустое значение, отсутствующий товар, мягко удалённый товар и товар без связи с тем же филиалом считаются отдельно. Один общий баннер может увеличить счётчик больше одного раза. |
| `category_targets` | Для каждой связи филиал→товар проверена категория товара в том же филиале. NULL, отсутствующая категория и mismatch активного/удалённого товара разделены. |
| `category_contents` | Обратная диагностика для живых филиалов: у товара с категорией, связанной с филиалом, может не быть собственной связи с ним. Категория сама по себе не публикует товар. Эти строки — кандидаты на проверку ожиданий каталога, не повод автоматически добавить товар филиалу. |
| `payload` | Тип JSON, число верхнеуровневых членов и диапазон размера; SQL NULL и JSON `null` раздельны. Не выводятся поля или значения. Необъектные варианты нужно проверить у писателей до ограничения формата. |

`is_active`, стопы, каналы, разрешения сотрудника и другие условия публикации не заменяют принадлежность филиалу и здесь не вычисляются. Ненулевые `missing_*`, неожиданные пары, дубли и mismatch оформить отдельным разбором по источнику записи и конкретным UUID в защищённой среде. Не чинить данные из этого агрегированного отчёта. Сравнить повторный отчёт на новом согласованном снимке после исправления с сохранённым baseline, учитывая изменения данных между снимками.
