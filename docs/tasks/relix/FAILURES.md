# Ошибки исходной сборки c44f7189

Сравнивать по модулю и имени или spec и имени, затем по симптому. Номер группы может измениться. Совпадение имени при другой ошибке расследовать заново. Исходные сбои не являются разрешёнными исключениями.

В первую очередь перепроверить stop-list, External ID, категории Analytics и Statistics, массовую копию, меню, переход из категории и заказ оператора. Эти падения мешают подтвердить выдачу и интерфейс каталога. Сбой лимита RefreshQueries относится к запросам филиала и сам по себе не измеряет ER. Причинная связь с ER не установлена. Остальные сбои также блокируют выпуск.

## [ExUnit 1](https://github.com/ShafranovKirill/delivest/actions/runs/52988262083/job/164064079500)

| Тест | Симптом |
|---|---|
| stop-list search and category persist in the URL (DelivestWeb.Staff.ProductLive.StopListTest) | После поиска нет строки супа |
| network overview does not show a saved branch order notifier (DelivestWeb.Staff.StaffShellTest) | Нет ожидаемой ссылки в навигации |
| the request journal shows the branch requests and filters errors (DelivestWeb.Staff.IntegrationLive.YandexDeliveryTest) | Не найден checkbox журнала |
| branch selection page the home page does not send kitchen staff to a disabled kitchen (DelivestWeb.Staff.BranchLive.BranchSelectTest) | Не совпал текст flash об отключённой кухне |
| legacy network route requires franchise access but chooser has no network card (DelivestWeb.Staff.BranchLive.BranchSelectTest) | Иной порядок query-параметров редиректа |
| single settings form includes a pending condition on review (DelivestWeb.Staff.SegmentLive.IndexTest) | Нет счётчика в review |
| draft conditions preview clients from selected branches before saving (DelivestWeb.Staff.SegmentLive.IndexTest) | Нет клиента в preview |
| invalid pending condition blocks review even if another was added (DelivestWeb.Staff.SegmentLive.IndexTest) | Нет ошибки целого числа |
| explicit add does not duplicate a condition on review (DelivestWeb.Staff.SegmentLive.IndexTest) | Не найден #segment-save |
| new local segment uses an explicit accessible branch without network permission (DelivestWeb.Staff.SegmentLive.IndexTest) | Филиал уже выбран |

## [ExUnit 2](https://github.com/ShafranovKirill/delivest/actions/runs/52988262083/job/164064079465)

| Тест | Симптом |
|---|---|
| shared product external ID badge follows the current branch (DelivestWeb.Staff.ProductLive.ProductsTest) | Нет badge External ID у второго филиала |
| connected queue bounds repeated branch checks and reflects branch and role changes (DelivestWeb.Staff.OrderLive.RefreshQueriesTest) | 3 запроса при лимите 2 |
| network report destinations render existing reports (DelivestWeb.Staff.AnalyticsLive.PlaceholderTest) | Редирект вместо отчёта |
| invalid report section redirects to statistics (DelivestWeb.Staff.AnalyticsLive.PlaceholderTest) | Редирект на dashboard вместо analytics/unknown |
| global statistics ignores old branch kitchen timers and notifications (DelivestWeb.Staff.StatisticsLive.IndexTest) | Нет обработчика overdue_confirm |
| shows sales, products and categories of the branch (DelivestWeb.Staff.StatisticsLive.IndexTest) | Нет названия категории в топе |
| open branch views and command search drop a revoked grant (DelivestWeb.Staff.CommonNavigationTest) | LiveView завершён с redirect на выбор филиала |
| analytics sidebar keeps section active and carries the selected period (DelivestWeb.Staff.CommonNavigationTest) | Путь не совпал с /staff/network/channels |
| branch list without create permission has no empty toolbar (DelivestWeb.Staff.CommonNavigationTest) | Остался toolbar |
| data and system landing offers five permitted actions and keeps transfer scope (DelivestWeb.Staff.CommonNavigationTest) | Не найден ожидаемый элемент landing |
| marketing branch selection hides CRM-owned loyalty (DelivestWeb.Staff.CommonNavigationTest) | Не найден ожидаемый элемент маркетинга |

## [ExUnit 3](https://github.com/ShafranovKirill/delivest/actions/runs/52988262083/job/164064079522)

| Тест | Симптом |
|---|---|
| top products and categories with shares (Delivest.AnalyticsTest) | Расхождение категорий в Analytics.categories |
| category snapshot survives catalog changes (Delivest.AnalyticsTest) | category_name nil вместо Напитки |
| analytics navigation opens chooser outside reports and keeps direct report links inside (DelivestWeb.Staff.BranchInUrlTest) | Путь не совпал с /staff/branches/select |
| order items keep their category (Delivest.AnalyticsTest) | category_name nil вместо Горячее |
| hub drops a selected branch after its staff assignment is removed (DelivestWeb.Staff.MarketingLive.NavigationTest) | Не получен ожидаемый redirect |
| order context stores cook_by timestamp when provided by the client (Delivest.Oms.OrderTest) | cook_by_in_past |
| advertising period is shareable and survives refresh and tab navigation (DelivestWeb.Staff.IntegrationLive.YandexAdsTest) | Нет ожидаемого элемента после навигации |
| network product and category details keep same names separate by branch (DelivestWeb.Staff.StatisticsLive.NetworkRoutesTest) | Пустой список Meals вместо двух филиалов |

## [operations-pos](https://github.com/ShafranovKirill/delivest/actions/runs/52988262088/job/164064268780)

| Тест | Симптом |
|---|---|
| staff-created-order.spec.ts:4:1 › on mobile a new order scrolls inside the catalog and the checkout form | 28 вместо 156 |
| staff-created-order.spec.ts:54:1 › an order created by an operator reaches the kitchen without manual confirmation | Кнопка undo вне viewport |

## [admin-catalog](https://github.com/ShafranovKirill/delivest/actions/runs/52988262088/job/164064268781)

| Тест | Симптом |
|---|---|
| dashboard-layout.spec.ts:5:1 › dashboard retains saved widgets after network navigation and adapts without horizontal scrolling | Три summary вместо одного |
| product-operations.spec.ts:29:1 › product operations copy idempotently and round-trip a downloaded workbook | 90 с ожидания счётчика Новых в preview |
| products-header.spec.ts:212:1 › mobile keeps selected product tab visible in local navigation | Не виден заголовок Меню |
| staff-table-columns.spec.ts:52:1 › category columns and ordering controls work from the category list | Не видна ссылка категории на товары |

## [analytics-ads](https://github.com/ShafranovKirill/delivest/actions/runs/52988262088/job/164064268787)

| Тест | Симптом |
|---|---|
| advertising-analytics.spec.ts:90:1 › advertising redirect, verified phone, checkout and OMS completion preserve the source | Число строк сравнения отличается от 2 |
| analytics-reports.spec.ts:212:1 › monthly network comparison ranks the exact branch table while preserving channel | Нет атрибута с kind ranking |
| staff-header-rollout.spec.ts:34:1 › staff page navigation and actions are present in the initial HTML | Не виден текущий пункт настроек |
| staff-header-rollout.spec.ts:88:1 › orders keep their authorized sections in the shared navigation on direct links | 0px вместо 2px |
| staff-system-analytics.spec.ts:71:1 › network overview compares two branches without changing the working branch | Не совпал CSS для summary |

## [settings-integrations](https://github.com/ShafranovKirill/delivest/actions/runs/52988262088/job/164064268791)

| Тест | Симптом |
|---|---|
| settings.spec.ts:91:1 › failed same-page brand save stays dirty, successful save clears the guard | Лишний branch в URL |
| staff-settings-navigation.spec.ts:55:1 › setting aliases in search open canonical editors with the correct scope | Текст #header-branch не совпал |
| staff-settings-navigation.spec.ts:170:1 › settings use the existing desktop sidebar and a mobile navigation row | Лишний branch в URL |
| staff-settings-navigation.spec.ts:265:1 › network navigation keeps scoped commands on the working branch | Не совпал href команды page-products |

Отдельные препятствия до тестов и SQL описаны в [исходной точке](README.md#исходная-точка). Успешные checkout и storefront-account не заменяют повтор шести групп на кандидате.
