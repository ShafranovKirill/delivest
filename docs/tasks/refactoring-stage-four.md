# Этап 4 · Управляющие приложения и совместимость

[Единое ТЗ](architecture-decomposition.md#stage-4) · [Формат транспорта](refactoring-stage-one-transport.md) · [Переход очереди платежей](refactoring-stage-two.md#обновление-и-откат-платежей)

## Состав поставки

| Дерево | Исходная версия | Проверяемая версия |
| --- | --- | --- |
| Server, gitlink | `bc5e3bd2a430f140e4938d4f8235339743fd72c1` | `bc5e3bd2a430f140e4938d4f8235339743fd72c1` |
| Client, gitlink | `4e9aa3056f17bc79ad75bf5bedbdd8615ad9b7c3` | `4e9aa3056f17bc79ad75bf5bedbdd8615ad9b7c3` |
| Bastion, включая лендинг | `b94fd0a10353f6ca8f743e46ee8917d93a277d19` | `c5a3fe40c7c371683f14ddd35e7b5dae21adafdd` |
| Node | `d3ae4e6d587447199564f39aa2ee95ce68210829` | `d3a7d9df5b9de519d5332d4fab0203a8011099e6` |
| Agent | `2c4ed78e84678d7658e794ff76c928b429961c94` | `85dc57fd00b794837de265a1e4e99917773afcfe` |
| Android | `2bf095ca80ac079015b9397dae726e06d96d10e2` | `2bf095ca80ac079015b9397dae726e06d96d10e2` |

Корневой срез до этапа — `90b40e8`. В этом дереве закреплены gitlinks Server и Client. Agent, Bastion, Node и Android поставляются отдельно. Ветки с реализацией этапа называются `codex/refactoring-stage-four` и продолжают результаты предыдущих этапов.

## Владение состоянием

- **Bastion.** Карточка установки выбирает маршрут и подписки. Окружение, версии, снапшоты и размещение имеют отдельные панели. Вкладки и журнал сохраняют пути и идентификаторы выполненных операций. Результаты Agent и Node читаются в контексте открытой установки. Браузер восстанавливает данные открытого редактора после переподключения.
- **Node.** Slipstream принимает события протокола и направляет сообщения по типу и monitor ref. Heartbeat собирает метрики, mobile registry владеет поллингом и подтверждениями снимков, обработчик команд владеет `busy`, очередью и ссылкой на задачу. Все переходы состояния выполняются в одном процессе. Сохранение результата в Journal предшествует отправке ответа.
- **Agent.** `Commands.run/3` сохраняет перечень действий и границу OperationLock. Compose, обновление, резервирование и перенос выполняются в модулях по ресурсам. Ожидание готовности вынесено из Release. Создание, чтение и проверка манифеста полной копии выделены вокруг существующего Archive. Повтор команды проходит через прежний CommandJournal.

Имена и payload событий Agent и Node, протокол Node v1, ключи записей обоих журналов, формат манифеста полной копии и внешний API сохранены. Изменение интерфейса Bastion — адрес выбранного результата в истории с `operation=<id>` и сохранение черновика окружения при переходах внутри карточки.

## Сборка

Контекст контейнеров собран через `git archive` корня `90b40e8` и обоих gitlinks из таблицы. Docker собрал amd64-образы `delivest-refactor4-client:local` (`sha256:14f2666b4fa53fdd1cdd5b216b37249b358a12426557a443b30a3e002d830a20`) и `delivest-refactor4-server:local` (`sha256:4470a2a59f7682dde9b8885b9422f67a6d744ed4ff5b583cf09b5a3b84a8542a`). Первая попытка сборки упёрлась в загрузку зависимостей. Повтор с `--network=host` собрал клиент. Для сервера локальная копия Dockerfile использовала уже установленный Tailwind 4.3.0 (`sha256:73f0e5459054e5cfaa8ab6f3b940f3fbe0f13cc7fd83bc24e7c655033c203400`), поскольку загрузка бинарника с GitHub завершилась тайм-аутом. Штатный Dockerfile в репозитории сохранён.

## Приёмка

### Управляющие приложения

- Bastion — `mix compile --warnings-as-errors` и `mix test test/bastion_web/live/instance_live_test.exs test/bastion_web/channels/instance_channel_test.exs test/bastion_web/channels/node_channel_test.exs`. Адресно прошли 52 теста. Финальный `mix precommit` прошёл 309 тестов. В обоих прогонах ноль падений. Проверены выбор результата Agent и Node после смены вкладки, поиск записи за пределами списка последних команд и восстановление формы окружения. Chromium подтвердил возврат изменённого черновика после переподключения LiveSocket и перехода «История» → «Настройки».
- Node — `mix compile --warnings-as-errors`, `mix test` (43 теста, 0 падений), `python3 -m unittest discover -s test -p 'test_*.py'` (35 тестов, 0 падений).
- Agent — `mix compile --warnings-as-errors`. `DELIVEST_POLICY_INTEGRATION=1 mix test` — 116 тестов, 0 падений, включая перенос состояния feature gates между временными PostgreSQL-базами. Временная установка и журнал покрывают восстановление прерванного обновления, отказ неизвестной команде и возврат сохранённого результата прежнего ID.
- Локальный Phoenix и реальные WebSocket-соединения прошли обе перестановки — прежний Bastion с новыми Agent/Node и новый Bastion с прежними Agent/Node. Agent исполнил `restart`, Node — `start`, Compose был имитирован. Прокси отбросил первый `command_result` Node, когда результат уже был записан в локальный Journal. После повторного JOIN Bastion передал исходный ID и принял сохранённый результат. В каждой комбинации счётчик запуска Compose равнялся единице, ID и статусы в журналах совпали.

Для повторения запустить [стенд транспорта](refactoring-stage-four/run.sh) из корня Delivest. Перед каждым запуском переключить соответствующие Git-деревья на версии из таблицы. Подставить путь к каталогу, содержащему три репозитория.

```bash
TEST_DB_PORT=5432 MIX_TEST_PARTITION=_refactor4_transport_old_bastion \
  bash docs/tasks/refactoring-stage-four/run.sh /home/kirill/storage/projects/delivest
TEST_DB_PORT=5432 MIX_TEST_PARTITION=_refactor4_transport_new_bastion \
  bash docs/tasks/refactoring-stage-four/run.sh /home/kirill/storage/projects/delivest
```

### Покупатель и staff

На PostgreSQL `delivest_e2e_refactoring_stage_four` Chromium подтвердил заказ от оформления до статуса, который staff изменил и покупатель получил. На закреплённом Client — 12 тестов, включая повтор checkout после потери ответа. На прежнем Client `3642a6c4530a7c328f3b25bafd1e6e691e0240c4` с тем же Server — 11 тестов. В обоих прогонах ноль падений. По отдельному адресу API и Vite использовались порты 4114 и 3114.

```bash
# server
DEV_DATABASE=delivest_e2e_refactoring_stage_four mix ecto.create
DEV_DATABASE=delivest_e2e_refactoring_stage_four mix ecto.migrate
DEV_DATABASE=delivest_e2e_refactoring_stage_four mix run priv/repo/e2e_seeds.exs

# e2e
export DEV_DATABASE=delivest_e2e_refactoring_stage_four
export DELIVEST_E2E_SERVER_PORT=4114 DELIVEST_E2E_CLIENT_PORT=3114
export E2E_ADMIN_URL=http://localhost:4114
pnpm exec playwright test tests/order-success.spec.ts tests/order-recovery.spec.ts \
  tests/checkout-return.spec.ts tests/storefront-bootstrap.spec.ts
```

Для прежнего Client повторить команду без `tests/order-recovery.spec.ts`. Отдельно прошли 38 тестов API и повторной доставки событий (0 падений).

```bash
# server
MIX_TEST_PARTITION=_refactoring_stage_four mix test \
  test/delivest_web/controllers/client/client_v1_contract_test.exs \
  test/delivest_web/controllers/client/mobile_contract_test.exs \
  test/delivest/events_test.exs test/delivest/events_remote_recovery_test.exs
```

### Android

На эмуляторе API 37 прежний подписанный APK этапа 7 (SHA-256 `24b5349022f2073f1cf82526633bc714d5e1dc18b190408631872356437e5158`) открыл меню, выполнил вход через тестового поставщика звонков и оформил самовывоз с оплатой наличными на обновлённом Server. После установки APK `2bf095c` поверх прежнего (SHA-256 `cf1034c07e3052c328c61a0f43a76ac4e19ffcf0b309e3989940d3d7c6d32587`) сессия сохранилась. Тот же заказ `01a659c2-0a7c-40ae-bda7-96b9f80e1502` открылся из активных заказов, состав и итог совпали. APK обращались к локальному API с помощью `adb reverse tcp:4006 tcp:4017`. Стенд использовал копию демонстрационной базы `delivest_refactor4_android`.

### Очередь и откат

[Фикстура очереди](refactoring-stage-four/queue.exs) ставит событие штатным `Events.record` и читает сохранённый Oban job на противоположной версии. Проверены Server `e5a918fb996789c48e237582225ebd23747f864f` и `bc5e3bd2a430f140e4938d4f8235339743fd72c1` на временной базе с добавочной таблицей. При возврате на `e5a918f` после завершённого capture новый журнал остался в базе. Старый обработчик прочитал оплаченный заказ и завершённую доставку, а повтор сохранённого job не вызвал провайдера. В обоих направлениях обработчик принял прежние поля `event_id` и `subscriber`, завершил доставку и оплату. Повтор сделал ноль дополнительных вызовов к имитатору. Каждый платёж отправлен один раз с исходным ключом `<payment_id>:capture`. При проверке уточнено имя очереди `payments` в инструкции второго этапа.

```bash
# server, актуальная версия
export MIX_ENV=test MIX_TEST_PARTITION=_refactor4_queue TEST_DB_HOST=127.0.0.1
mix ecto.create
mix ecto.migrate
fixture=../docs/tasks/refactoring-stage-four/queue.exs
mix run "$fixture" enqueue /tmp/refactor4-new-job.json

# server, e5a918f на той же базе
mix run "$fixture" deliver /tmp/refactor4-new-job.json
mix run "$fixture" enqueue /tmp/refactor4-old-job.json

# server, актуальная версия
mix run "$fixture" deliver /tmp/refactor4-old-job.json

# server, e5a918f после подтверждённого capture
mix run "$fixture" verify-delivered /tmp/refactor4-old-job.json
```

Для возврата управляющих приложений собрать предыдущие версии из таблицы, сохранив данные и журналы. Переключение исходных версий проверено обеими комбинациями WebSocket. Для возврата более раннего Server/Client вернуть соответствующие gitlinks и выполнить порядок остановки и сверки платежей из инструкции второго этапа. Новую таблицу можно оставить при откате кода. Полный preflight, выпуск и выкладка выполняются штатным процессом. У Agent попытка `git fetch origin` вернула ошибку «repository not found» для настроенного remote. Для сравнения обеих версий использованы зафиксированные локальные SHA.
