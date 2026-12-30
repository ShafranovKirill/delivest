---
applies_to: "**"
read_when: "Выбор инструкции"
---

# Выбор инструкции

Пути от корня сборки. В отдельном репозитории начать с его AGENTS.md. Статусы CI относятся к [checks.yml](../.github/workflows/checks.yml), [граф и измерения](../docs/athena/01.md) описывают область действия проверок. Пример ошибки при выборе — проверить возврат только тестом формы. Проследить запись и повтор у Payments.

| Путь или задача | Читать | Проверка из корня |
|---|---|---|
| Контексты и API | [Архитектура](architecture.md), [фасады](facades.md), [владение](domain.md) | `cd server && mix test test/delivest_web/live/staff/integration_live/presentation_test.exs` |
| Возврат | [Платёж](../server/.agents/payments.md), [интеграции](../server/.agents/integrations.md), [Ecto](../server/.agents/ecto.md) | `cd server && mix test test/delivest/payments_test.exs test/delivest/payments/online_fiscal_test.exs` |
| server/priv/repo/migrations | [Миграции](data-and-migrations.md), [Ecto](../server/.agents/ecto.md) | `python3 scripts/test-release-upgrade.py` |
| staff, отзыв franchise.read | [Доступ](security.md), [LiveView](../server/.agents/liveview.md), [Phoenix](../server/.agents/phoenix.md) | `cd server && mix test test/delivest_web/live/staff/network_operations_live_test.exs` |
| Долговечное задание | [OTP](../server/.agents/elixir.md), [интеграции](../server/.agents/integrations.md) | `cd server && mix test test/delivest/analytics/reports_test.exs` |
| Vue, доставка | [Витрина](../client/.agents/frontend.md), [домены](domain.md) | `cd client && pnpm test:regression` |
| Mobile | AGENTS.md → .agents/mobile.md, [совместимость](../docs/tasks/ADR-S3-MOBILE-COMPATIBILITY.md) | В Mobile `npm run typecheck` и `npm test` |
| Node, повтор команды и Bastion | AGENTS.md → .agents/integrations.md каждого, [доступ](security.md) | В Node `mix test test/journal_test.exs`, в Bastion `cd bastion && mix test test/bastion/managed_rollout_test.exs` |
| Среда и сдача | [Среда](environment.md), [тесты](testing.md), [ревью](quality.md) | `git diff --check` и адресные команды выше |

[Пять контрольных маршрутов](acceptance.md) · [Владельцы, графы и откат Афины](../docs/athena/12.md)
