# Entity relations: инвентаризация этапа 01

Дата: 31.12.2026. Срез исходников: текущая ветка `codex/entity-relations-hardening`; передача указывает проверенные gitlinks server `8e04c73b6bb51e7836e2c6c073f2c14f6798d6ac` и client `edea8f9a420422eab451b9186469ba8f8b8a1ea5`. Актуальность подтвердить по gitlink/HEAD перед следующим этапом. Данные работающей БД не читались; наличие и число аномалий неизвестны.

## Хранение и общий фасад

- `server/lib/delivest/relations/entity_relation.ex:1-27`: Ecto schema `entity_relations`, UUID `from_id`/`to_id`, строковые discriminator-типы, map payload (default `%{}`), уникальная направленная четвёрка через `entity_relations_unique_index`. Нет Ecto-ассоциаций/FK к обеим целям: тип и ID полиморфны.
- `server/lib/delivest/relations/entity_relations.ex:6-55`: `create_relation/6` вставляет через переданный repo и conflict-обновляет все поля, кроме `id`/`inserted_at` (включая payload и `updated_at`); delete/exists/list в обратную и прямую стороны работают через глобальный Repo.
- `server/lib/delivest/relations.ex:1-10`: публичный delegate фасад. Типы не ограничены реестром на уровне фасада.
- `server/lib/delivest/identity/branch.ex:28`: Branch `many_to_many` через EntityRelation. Это только ассоциация; polymorphic join не связывает типы получателей штатным FK.
- `server/priv/repo/migrations/20261210000004_baseline_catalog.exs:46-55,210-214,260-265`: baseline задаёт таблицу/PK, индекс по `(to_entity_type,to_id)` и уникальность четвёрки, но не FK на polymorphic endpoints. Baseline не менять.

## Чтение и запись по сценариям

| Сценарий | Файлы / точки входа | Что происходит / риск |
|---|---|---|
| Каталог товара по филиалу, выборки/прямые joins | `net/products.ex:14,61,73,102,117-123,144,157,177,478-490,502,535,639`; `net/categories.ex:14-29`; `net/catalogs.ex:78,112`; `net/public_offers.ex:353-378` | Идентификаторы часто сначала берутся по Branch→Product/Category, часть выборок соединяет `entity_relations` напрямую. Категорийный публичный preload товаров проверяет Branch→Product отдельно от связи категории. Проверить все запросы на мягкое удаление, доступность товара и утечки чужих ID при старых/невалидных связях.
| Проверка доступности объекта | `net/branch_scope.ex:1-25`; фасад `Net.fetch_*` в `net.ex:109-115`; `net/staff_catalog.ex:19,28,34`; `net/product_editor.ex:81`; `net/suggestions.ex:15`; `net/stops.ex:83` | BranchScope отображает тип schema → строковый relation type и спрашивает `related?`. Это точка повторного использования, но проверка принадлежности сама по себе не доказывает разрешение сотрудника.
| Категории: публичное/staff чтение и CRUD | `Net.Categories.list_category_for_branch/2`, `list_staff_categories_for_branch/3`, `create_category/3`, `update_category/3`, `delete_category/2`, `update_category_order/4` (`net/categories.ex:12-29,42-57,83-101,144-190,201+`) | Создание категории и relation выполняются в Ecto.Multi. Есть общий список филиалов/SharedOwnership. Физическое `Repo.delete(category)` в `SharedOwnership.write(...)` сохраняет `branch_ids` до удаления и инвалидирует все эти menu caches, но relation явно не очищает (`:175-190`).
| Товары: создание/копирование/привязка | `net/products.ex:222,295`; `net/product_operations.ex:419,520`; `net/menu_import.ex:242,272`; `mix/tasks/delivest/create_menu.ex:115,151`; `example_seed.ex:142,179` | Записи идут несколькими путями: доменные операции, импорт меню, seed и mix task. Есть вызовы с `%{}` и без payload; контракт повторной записи сейчас заменяет payload. Охват транзакций и допуск сторонних ветвей сверить по вызывающим функциям.
| Товары: массовые операции и межфилиальные копии | `net/product_operations.ex:30,49,342-380,419,443,488,520,637`; `net/products.ex` см. выше | Используются групповые ID-выборки, проверки связи, копирование категории/товара и relation. Проверить права на объединение старых и новых владельцев, сохранение ссылок и число запросов.
| Баннеры (Stock): чтение/запись/удаление | `net/stocks.ex:11-40,47-94,96-161,164-181,202+` | Создание Stock+Branch relation находится в Multi. Update/order/delete авторизуются через `get_stock_branch_id/1` (`:179-182`), который берёт `List.first()` из владельцев. При нескольких филиалах проверяется только первый; при нуле владельцев аргумент authorize становится nil. `Repo.delete(stock)` не удаляет relation явно. Cache инвалидируется только одним branch ID.
| Snapshot export/import/apply | `site_snapshot/export.ex:131-132`; `site_snapshot/import_plan.ex:383-432`; `site_snapshot/apply.ex:364`; `site_snapshot/import_plan.ex:432` | Export получает продукты/категории через фасад. Import plan содержит прямые joins и обратный `list_source_ids`, вычисляя филиалы сущности. Apply создаёт связь. Важно сохранить доверенную границу импорта, отсутствие payload vs `%{}`, совместимость существующих UUID/связей, транзакции и восстановление после ошибки.
| Импорт меню | `net/menu_import.ex:242,272` | Новые категории/товары получают relation к выбранному филиалу. MenuImport.apply/4 вызывал EntityRelations напрямую. Несовпадение с {:ok, _} вызывало MatchError внутри транзакции. В 02 вернуть ошибку через rollback.
| Экспорт меню | `net/menu_export.ex:45`; `net/products.ex` | Получает связанные ID филиала и формирует выгрузку; проверить мягко удалённые/отсутствующие сущности.
| Каталоги/ревизии/кэши | `net/catalogs.ex:78,112`; `net/categories.ex`; `net/stocks.ex:33-39,86-91,106-111,125-131,151-156`; `storefront/revisions.ex:119-139,459-460` | Миграция `20261230120000_scope_catalog_menu_revisions.exs:5-83` ставит построчные триггеры меню и отдельный глобальный триггер историй на операцию с products/entity_relations. `Storefront.Revisions.handle_info/2` принимает PostgreSQL `storefront_revision` notification и планирует refresh через 50 ms; stories purge `:stock_cache` (`:459-460`). Stock cache живёт до часа, write-path invalidation адресный.
| Read-path вне обычного каталога | `oms/order_timing.ex:145`; `net/public_offers.ex:353-378`; `net/combos.ex:51`; `net/stops.ex:216` | Прямые joins и списки товаров влияют на рекомендации/офферы/остановки/операционный расчёт. Убедиться, что они сохраняют филиальный scope и не обходятся через прямой ID.
| Seed/демо | `example_seed.ex:127,142,179,214,264,269`; `mix/tasks/delivest/create_menu.ex:115,151` | Создают/проверяют отношения и баннеры; проверить идемпотентность, конфликтные payload и очистку тестовых данных.

## Удаления, целостность и гонки

- Схема не гарантирует существование Branch или целевого объекта для динамических `to_entity_type`; неизвестные строки и orphan возможны при прямом SQL/старых путях. Фактическое состояние не измерялось.
- Физическое удаление категории найдено в `net/categories.ex:186`; Stock удаляется в `net/stocks.ex:152`. Обе точки требуют транзакционной очистки отношений (категория также имеет product/category несовпадения как отдельный смысл). Для Product проверить весь lifecycle отдельно: мягкое удаление должно сохранять relation для восстановления согласно ТЗ.
- `create_relation` имеет уникальность, но конфликтная запись перезаписывает payload. Итоговая запись/параллельный конфликт нуждаются в проверке на этапе 02. Между авторизацией владельцев и Repo.update/delete/add relation нет общего гарантированного lock-протокола в найденных верхних функциях; риск TOCTOU проверить при реализации 03–04.
- Snapshot import/export и seed содержат самостоятельные пути. Инвентаризация подтверждает места вызовов, но не подтверждает поведение на живых повреждённых данных.

## Диагностический отчёт и приёмка этапа

Поддерживаемый отчёт — [`audit.sql`](audit.sql), запуск и трактовка — [`DIAGNOSTICS.md`](DIAGNOSTICS.md). Отчёт и фикстура включены в GitHub Actions; фактический запуск отложен до разрешённой публикации. Черновик сохранён как исторический источник. SQL на данных не выполнялся. Частота аномалий, длительность и планы SQL неизвестны. Автоматического исправления данных нет.

## Решения для этапов 02–05

- **02:** закрытый реестр Branch→Product/Category/Stock; общий API и одинаковое поведение на обе стороны; различать отсутствие payload и явное `%{}`; при idempotent повторе не перетирать метаданные; сохранить старые ошибки/публичный фасад; выбрать границу доверенного импорта.
- **03:** заменить first-owner для Stock; повторно проверять актуальные права для всех старых/новых owners при update/order/delete/relink; держать ownership и объект в одном согласованном lock/transaction flow; проверить продукт баннера отдельно для каждого филиала на записи и публичном чтении; обновлять все затронутые ревизии/cache после commit.
- **04:** атомарно очищать связи при физических удалениях категории/баннера; сохранить мягкое удаление Product и его relation; принять DB-гарантии для обеих сторон с учётом прямого SQL и конкурирующего delete/insert; additive migration с безопасной остановкой на старых аномалиях.
- **05:** сверить переведённых в 02 писателей (import, snapshot, seed, mix task, bulk/copy), проверить readers/exports/операционные запросы, измерить N+1 и зафиксировать решения по альтернативам/рекомендациям и другим кандидатам без переноса unrelated relations.

## Проверки и уверенность

Codebase Memory проекты `Delivest` и `Delivest-ex` обновлены 31.12.2026. `Delivest-ex` полный индекс успешен; `Delivest` обновлён ведущим в fast mode. Static search дополнительно использован для всех строковых вызовов/прямых joins. Локальные тесты и SQL не запускались. Карта основана на исходниках и не доказывает отсутствие строковых SQL в динамических query fragments; дополнительные пути сборки приведены ниже.

## Конкретные UI и HTTP consumers

| Поверхность | Маршрут / функция | Делегат и relation scope |
|---|---|---|
| Staff категории | router `lib/delivest_web/router.ex:600-608`, LiveView `DelivestWeb.Staff.CategoryLive.Categories` (маршруты index/edit/products/new) | Реализация CRUD в `Net.Categories.list_staff_categories_for_branch/3`, `create_category/3`, `update_category/3`, `delete_category/2`; просмотр публичного меню идёт через `Catalogs.get_menu_for_branch/1` и `list_category_for_branch/2`. |
| Staff товары/массовые операции | router `router.ex:610-628`; `Staff.ProductLive.Products`, `Bulk`, `Operations`, `StopList`, `Suggested` | `Products` → `Net.Products` CRUD/soft delete/order; `Bulk`/`Operations` → `Net.ProductOperations`; `StopList` → `Net.Stops`; `Suggested` → `Net.Suggestions`. Scope через выбранный branch и/или BranchScope/SharedOwnership. |
| Staff баннеры | router `router.ex:631-635`; `Staff.StockLive.Stocks` | `Net.Stocks.list_staff_stocks_for_branch/2`, `create_stock/3`, `update_stock/3`, `update_stock_order/4`, `delete_stock/2`; update/order/delete используют single-owner `get_stock_branch_id/1`. |
| Staff касса и заказ | `Staff.PosLive.Index` (`live/staff/pos_live/index.ex:18`), `Staff.OrderLive.OrderForm` (`live/staff/order_live/order_form.ex:58`) | Оба запрашивают `Net.Catalogs.get_menu_for_branch/1`; меню ограничено выбранным филиалом. |
| Public menu/product | router `router.ex:268-269`: `GET /branches/:branch_id/menu` → `Menu.MenuController.index`; `GET /branches/:branch_id/products/:product_key` → `Menu.ProductController.show` | Контроллеры вызывают `Net.PublicOffers`, в том числе `PublicOffers.product/2`; источник меню — `get_menu_for_branch` / uncached equivalent и `Net.list_category_for_branch`. |
| Public stocks | router `router.ex:266`: `GET /:branch_id/stocks` → `Stock.StockController.index` | `Net.list_stocks_for_branch/1` → `Stocks.fetch_stocks_for_branch/1`, Branch→Stock IDs, active stock records; Cachex keyed by branch. |
| Public offers | `Net.PublicOffers.menu_fresh/1, menu_fresh_known_active/2, product_query/1, category_query/1` (`net/public_offers.ex:39,49,353-378`) | `Catalogs.get_menu_uncached_for_branch/1` и direct EntityRelation joins для филиального товара/категории в правилах офферов. |
| SEO и выгрузка | `server/lib/delivest_web/controllers/seo/{landing,sitemap_controller,catalog_controller}.ex` | Через PublicOffers вызываются product_exists?, product, category, category_preview, sitemap_products, categories, batches. В 03 и 05 проверить исключение чужих товаров из HTML, карты сайта и выгрузки. |
| External menu export | `Integrations.YandexEda.Menu` (`integrations/yandex_eda/menu.ex:11`), staff export/workbook routes `router.ex:371-372` | Формируют экспорт из `Net.list_category_for_branch/1` или product export; данные уже имеют branch scope. |

## Lifecycle Branch/Product и background/cache consumers

- Branch не hard-delete в найденном staff lifecycle: `Identity.Branches.do_soft_delete_branch/3` (`identity/branches.ex:500-540`) транзакционно блокирует живую запись, удаляет только записи `staff_branches` и устанавливает `deleted_at`; EntityRelation для Branch остаётся. Cache branches/slug удаляется после commit (`:533-535`). Сохраняются связи с архивным филиалом, которые диагностике следует отличать от несуществующего Branch. Проверка полного набора branch callsites на обходы физического удаления не выявила `Repo.delete(Branch)`.
- Product staff lifecycle использует только soft delete: `Net.Products.do_soft_delete_product/2` (`net/products.ex:609-634`) ставит `deleted_at` внутри `SharedOwnership.write/2`; relation не удаляется. Bulk `soft_delete_products/3` (`:637-679`) делает `Repo.update_all` под `SharedOwnership.write`, оставляя relations и публикуя invalidation/broadcast всем сохранённым owners. Для восстановления продукту нужно снять `deleted_at`; отдельная функция restore по текущему поиску не обнаружена. В `net/products.ex` hard-delete продукта не найден.
- Category hard delete: `Net.Categories` вызывает `Repo.delete(category)` внутри `SharedOwnership.write` (`categories.ex:165-190`); код сохраняет `branch_ids` до удаления и затем инвалидирует каждый (`:186-188`), но явной очистки EntityRelation в функции нет. Проверить DB поведение с оставшимися links/ограничениями.
- Stock hard delete: `Net.Stocks.do_delete_stock/2` вызывает `Repo.delete(stock)` (`stocks.ex:147-159`); relation cleanup не выполняется явно, и branch cache invalidation идёт только для `List.first()` owner (`:179-181`).
- В приложении не найден отдельный Oban/фоновой job, который напрямую читает/пишет EntityRelation. Snapshot, меню и media consumers выполняются как обычные вызовы. Фоновые/асинхронные downstream уведомления: `Net.Products.broadcast_change/2` после soft-delete (`products.ex:626,667`) и `Storefront.Revisions` consumer (`storefront/revisions.ex:119-139,233-389`); он чистит menu/story caches по уведомлениям из DB revision trigger, включая `:stock_cache` для stories (`:459-460`). Нужно отдельно проверить порядок публикации/commit и охват всех owners при relation changes.
- Каталожные версии: `Net.Catalogs` bumps и invalidates (`net/catalogs.ex:33-40,78-139`); миграция `20261230120000_scope_catalog_menu_revisions.exs` ставит триггеры на `entity_relations` и собирает Branch IDs для OLD/NEW rows (`:5-83`). При массовой записи меню обновляется для каждой строки, истории глобально для каждой команды; app-level cache callbacks остаются разрозненными.
- Stock cache consumer: публичный `Stocks.list_stocks_for_branch/1` → `list_enabled_stocks/1` → `Cachex.fetch(:stock_cache, branch_id, ...)` (`stocks.ex:29-40`). Обычные stock update/order/delete очищают только один key; snapshot apply очищает весь stock cache (`site_snapshot/apply.ex:85`), menu import — ключи всех affected_branches (`menu_import.ex:358`).

## SQL диагностика

Поддерживаемый отчёт [`audit.sql`](audit.sql) и [`DIAGNOSTICS.md`](DIAGNOSTICS.md) задают безопасный запуск на согласованном снимке. [`audit-draft.sql`](audit-draft.sql) — исторический черновик. Исполняемая фикстура проверяет ожидаемые агрегаты в CI; её результат пока не получен.

## Повторное ревью этапа 01 на исходной базе

| Путь | Поведение на момент инвентаризации и решение |
|---|---|
| `examples/demo-menu/apply.exs:68,211–220`, `examples/demo-menu/stars.exs:49` | Выборка через EntityRelation. Apply в транзакции напрямую удалял связи вне набора и повторно записывал остальные с пустыми метаданными. В 02 провести обе операции через фасад. Stars оставить групповое чтение для проверки в 05. |
| `server/priv/repo/e2e_seeds.exs:110–350`, `server/priv/repo/local_f01_demo_seeds.exs:158,178`, `scripts/load/seed.exs:37,57` | Подготовка данных связывает категории и товары. В 02 убрать явный сброс метаданных. Нагрузочный скрипт уже вызывает /5. |
| `server/test/support/factory.ex:96`, `server/test/support/order_fixtures.ex:11` | Тесты передавали произвольный UUID филиала. Создавать настоящие записи до присоединения. Для проверки архива сначала создать связь, затем удалить товар мягко. |
| `server/lib/delivest/storefront.ex:24–32,248,490`, `storefront/stories_projection.ex:2–16` | Bootstrap и section используют отдельный кэш по ревизии и некэшированную загрузку Stocks. Проекция проверяет активность и deleted_at товара перед выдачей slug, но не его филиал. В 03 закрыть вместе с обычным HTTP-ответом и staff preload. |
| `server/lib/delivest/example_seed.ex:192–214` | Для баннера товар выбирается по имени без фильтра филиала. В 03 проверить назначение и здесь. |
| `server/priv/repo/migrations/20261210000004_baseline_catalog.exs:330–336` | Оба FK products.category_id и stocks.product_id используют ON DELETE SET NULL. Это не очищает entity_relations. В 04 учесть эффекты смены категории у оставшихся товаров. |

В миграции `20261230120000_scope_catalog_menu_revisions.exs` строки 11–16 задают глобальную ревизию stories даже для команды без затронутых строк. Строки 27–36 и 57–65 обрабатывают OLD и NEW для связей Branch → Product/Category по строкам, TRUNCATE меняет меню глобально. Функции из `20261210000054_queue_storefront_revisions.exs:18–69` суммируют delta в storefront_revision_pending по транзакции, секции и области. NOTIFY становится виден после commit. Revisions читает основную и ожидающую таблицы. Для безопасного повтора в 02 нужно обойтись без INSERT, UPDATE или DELETE, включая INSERT ON CONFLICT DO NOTHING на уже известной связи.
