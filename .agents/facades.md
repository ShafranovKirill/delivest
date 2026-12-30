---
applies_to: "**"
read_when: "Выбор публичной операции"
---

# Выбор публичной операции

Для каждого потребителя записать субъект, область, параметры, результат, ошибки, эффекты и повтор. Простой неизменный контракт допускает делегирование, например Delivest.Oms.get_cart/1 → Carts. Внутренние команды не вызывают свой фасад. Не экспортировать внутренний changeset как ошибку HTTP.

## Принятые примеры этапа 02

[Presentation](../server/lib/delivest_web/live/staff/integration_live/presentation.ex) получает статусы через [Integrations](../server/lib/delivest/integrations.ex). Доступ к странице проверяет staff. Для сети `for_network/0` возвращает карту по provider только для строк без филиала. Для конкретного ID `for_branch/1` добавляет местные строки. При совпадении провайдера местная запись имеет приоритет независимо от порядка SQL. Пустая выборка даёт `%{}`. [Health](../server/lib/delivest/integrations/health.ex) определяет поля проекции. Подписи и цвета остаются в UI. Повтор читает текущее состояние без запуска проверки провайдера.

[BranchFormComponent](../server/lib/delivest_web/live/staff/branch_live/branch_form_component.ex) поручает [Identity](../server/lib/delivest/identity.ex) повторное чтение через `reload_branch_for_staff(staff, branch_id)`. На каждой попытке владелец перечитывает сотрудника и назначения, проверяет `branches.read`, загружает неудалённый филиал и info напрямую из БД. Кеш может содержать версию до конфликта. Только `{:ok, branch}` заменяет исходную версию и сбрасывает черновик. При отказе или удалении форма сохраняет ввод и показывает ошибку. Право записи проверяют отдельно.

В server выполнить `mix test test/delivest/integrations/health_test.exs test/delivest/identity/reload_branch_for_staff_test.exs test/delivest_web/live/staff/branch_live/edit_test.exs test/delivest_web/live/staff/integration_live/{presentation,shared_scope,state_components}_test.exs`. Возврат Repo в эти два модуля блокируют [граф и контроль исключений](../docs/athena/01.md).
