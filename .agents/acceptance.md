---
applies_to: "**"
read_when: "Проверка инструкций и повторная приёмка"
---

# Приёмка инструкций

[Этап 00](https://app.notion.com/p/43a31ec95e44817d8ad5d214fc458064) · [UI-10](../docs/admin/stage-10/README.md). До переноса корень смешивал предпочтения моделей с процессом, server содержал общий шаблон, у трёх клиентов и исполнителей отсутствовал AGENTS. Теперь у каждого из шести репозиториев есть вход. Сопоставление ведётся от корня 6fe66f1 и server e6af3b20.

| Старое правило | Новое место |
|---|---|
| Контекст только из раздела Delivest, запрет поиска в личных разделах | [Корень](../AGENTS.md), раздел о Notion |
| Персональные модели, явные параметры исполнителей | Глобальный AGENTS, раздел ролей Delivest. Отдельное решение для ведущего цепочки зафиксировано в карточке 00 |
| Разделение поиска, реализации и независимого ревью, возврат замечаний, честный отчёт, сохранность правок | [Качество](quality.md) и корень |
| Основные папки, без копий, fetch, чистота, codex/* от develop, Conventional Commits | Корень, Git workflow, сохранён дословно. Для этой цепочки согласована база принятого UI-10 |
| Инвентаризация релиза, коммит подмодуля перед gitlink, запрет force push | Там же |
| Manifest, точные SHA и compatibility, повторная сверка при изменениях и выпуске | Там же и [миграции](data-and-migrations.md) |
| «Пуш в Девелоп», первый полный прогон, условия повторного, исключение на одну отправку, CI на финальном SHA, PR develop → main, production только main | Корень, Git workflow. На production, разрушительные операции и внешние сообщения нужно отдельное разрешение |
| Server Phoenix, Req, JS/CSS, HEEx, формы, streams, Mix и ExUnit | [Карта server](../server/.agents/00-index.md) и [проверки](testing.md). Общий precommit уступает ограничениям на полный прогон |
| Bastion, отдельные истории и тома, выпуск | Локальный AGENTS Bastion, раздел Git и правила Phoenix |
| ADR каталога, API, Mobile, фоновых расчётов и платежей | [Владение](domain.md), [платежи](../server/.agents/payments.md), локальный mobile.md |

## Пять проходов от AGENTS

В 00 проверялась навигация. [В 12](../docs/athena/12.md) повторены пять маршрутов с тестами. Команды для последующих изменений указаны от корня названного checkout. CI сборки выполняет ExUnit, Vitest и проверку release-upgrade, CI Node выполняет ExUnit. [Проверки зависимостей](../docs/athena/01.md) добавлены в 01. Гонка отзыва покрыта с 03.

| Маршрут | Владелец и допустимый вход | Ошибка и способ её обнаружить | Проверка |
|---|---|---|---|
| server → 00-index → payments | Payments.refund/4 | Повтор при timeout без сверки. Считать записи и реальные отправки | `mix test test/delivest/payments_test.exs test/delivest/payments/online_fiscal_test.exs` |
| Корень → 00-index → data-and-migrations | Владелец схемы в server/priv/repo/migrations и ответственный за выпуск через migration_diff и policy_for | Сравнение с develop вместо manifest. Сверить пару SHA и план восстановления | `python3 scripts/test-release-upgrade.py` |
| client → frontend | Cart собирает вход, fulfillment/useDeliveryQuote запрашивает расчёт | Старый subtotal после правки корзины. Изменить сумму при том же адресе и поменять порядок ответов | `pnpm exec vitest run tests/delivery-quote-race.test.ts tests/delivery-quote-summary.test.ts tests/checkout-payload.test.ts` |
| Node → integrations | DelivestNode.Journal.claim/3, result/1 | Новый ID после неизвестного результата. Оборвать ответ и сопоставить журнал с фактическим эффектом | `mix test test/journal_test.exs test/managed_integration_test.exs` |
| server → 00-index → liveview | Identity.ACL и NetworkOperationsLive.handle_async | Отозвать franchise.read до доставки результата, проверить очистку report и redirect. Барьер между чтением и доставкой результата | `mix test test/delivest_web/live/staff/network_operations_live_test.exs` |

## Повтор измерений 01

Снять старый подсчёт отдельно от полного графа. Зафиксировать SHA, команды, исключения и пары модулей. Различать типы и вызовы, тесты и runtime, относительные и динамические импорты.

- Web → Repo (включая HEEx, preload, Presentation, BranchFormComponent и telemetry отдельно), web → Oms.Orders и внутренние схемы.
- Ядро → DelivestWeb, LiveView, Conn и формы. Отдельно Payments/Fiscal → пагинация, Gettext, конфигурация Endpoint и запуск.
- Контекст → внутренности соседа, обратный вызов своего фасада, CLI и worker → команды и адаптеры. Проверить границы commit и права исполнителя.
- Vue cart ↔ fulfillment, account ↔ order, branch ↔ order, cart ↔ menu. Отделить generated API и публичные импорты. Для пилотов сохранить SQL по фазам, ключ запроса и сценарий позднего ответа.
