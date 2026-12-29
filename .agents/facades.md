---
applies_to: "**"
read_when: "Выбор публичной операции"
---

# Выбор публичной операции

Для каждого потребителя записать субъект, область, параметры, результат, ошибки, эффекты и повтор. Простой неизменный контракт допускает делегирование, например Delivest.Oms.get_cart/1 → Carts. Внутренние команды не вызывают свой фасад. Не экспортировать внутренний changeset как ошибку HTTP.

Для нового правила выборки нужен сценарий. Сейчас Presentation.context(nil) делает Repo.all для сетевых статусов, а филиал использует Health.for_branch/1. План Health.for_network/0 должен вернуть карту по provider для записей без филиала. Передавать nil в сравнение филиала ошибочно. На ревью сравнить пустую сеть и два филиала, SQL и число запросов. Цвета остаются в Presentation. В server выполнить `mix test test/delivest_web/live/staff/integration_live/{presentation,shared_scope,state_components}_test.exs`. ExUnit есть в CI, новые обращения web к Repo блокирует [граф](../docs/athena/01.md).
