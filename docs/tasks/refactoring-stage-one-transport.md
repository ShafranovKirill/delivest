# Этап 1 · Контракты Bastion, Agent и Node

[Единое ТЗ](architecture-decomposition.md#stage-1)

Снимок на 5 декабря 2026 года. Bastion 0.2.1 (`2724aec`), Agent 0.1.0 (`2c4ed78`), Node 0.4.1 (`d3ae4e6`). Номера приложений видны в регистрации и heartbeat. У Node отдельно передаётся `protocol_version: 1`. Совместимость Agent определяется возможностями из join и форматом команды.

## Каналы и подтверждения

| Событие | Agent | Node |
|---|---|---|
| Подключение | `/agent/websocket`, параметры `instance_id` и `token`, тема `instance:<instance_id>` | `/node/websocket`, заголовок `x-delivest-node-token`, тема `node:<node_id>` |
| Join | `name`, `hosts`, `agent_version`, `actions`, `capabilities`. Поддерживается возможность `release_manifest_v1`. Bastion регистрирует франшизу и подключает её к Presence. | `protocol_version: 1`, необязательные `capabilities`. В ответе `capabilities` и `mobile_registry_generations`. Без мобильной возможности приходят пустой список и пустой объект. |
| `heartbeat` | Состояние контейнеров, конфигурации и метрики. `running` равен `null` в покое или содержит `id` и `action`. Bastion хранит состояние, метрики и отвечает `ok`. | `sample_id`, `sampled_at`, `version`, `metrics`, `infrastructure`, `instances`. У наблюдения франшизы обязательны `instance_id`, `placement_revision`, `status`, опциональны `release_version`, `transfer_ready`, `restart_guard`. Bastion подтверждает `ok`, при отказе возвращает `invalid_heartbeat`. |
| `command` от Bastion | `id`, `action`, `args`. При повторной доставке обновления с манифестом сохраняются исходные ID и манифест релиза. | `protocol_version`, `operation_id`, `node_id`, `instance_id`, `placement_revision`, `action`, `args`. Получатель сверяет ID узла, ревизию размещения и допустимость действия. |
| Начало и ход | `command_started` с `id`. Bastion подтверждает `ok`. | `command_ack` с `operation_id`, затем `command_progress` с `operation_id` и `progress`, например `{"stage":"executing"}`. Bastion после записи подтверждает `ok` для каждого события. |
| `command_result` | `id`, `ok` (boolean), `output`. Bastion отвечает `ok` и хранит итог в записи команды франшизы. | `operation_id`, `status` (одно из `ok`, `error`, `unknown`), `result` (объект). Bastion подтверждает запись `ok`, при неизвестном ID возвращает `operation_not_found`. `unknown` сохраняет операцию доступной для сверки. |
| Повтор и отказ | Повторный join возвращает ожидающую команду с прежним ID. Агент берёт готовый результат из журнала. После перевода франшизы на Node новый Agent join отклоняется, старое соединение получает `managed_by_node` на heartbeat, начало и результат. | Повторный join возвращает ещё доставляемую операцию с прежними ID и ревизией. Для резервного копирования доставка может обновить временные реквизиты. Повтор результата завершённой операции подтверждается без перезаписи строки. Чужая тема даёт `unauthorized`, другая версия протокола — `unsupported_protocol`, смена размещения — `stale_placement` при попытке изменить операцию. |

[Канал Agent в Bastion](https://github.com/ShafranovKirill/delivest-bastion/blob/2724aec/bastion/lib/bastion_web/channels/instance_channel.ex) · [Канал Node в Bastion](https://github.com/ShafranovKirill/delivest-bastion/blob/2724aec/bastion/lib/bastion_web/channels/node_channel.ex) · [Клиент Agent](https://github.com/ShafranovKirill/delivest-agent/blob/2c4ed78/lib/delivest_agent/bastion.ex) · [Клиент Node](https://github.com/ShafranovKirill/delivest-node/blob/d3ae4e6/lib/delivest_node/channel.ex).

Мобильное расширение Node согласуется через `mobile_registry_v1`. `mobile_registry_snapshot` содержит `instance_id`, `placement_revision`, `registry_revision`, `format_version`, `observed_at`, `applications` и, при наличии, `registry_generation`. Bastion присылает `mobile_registry_ack` с ID франшизы, ревизиями и статусом обработки. Дубликат подтверждается со статусом `duplicate`. Без согласованной возможности ответ — `unsupported_extension`. Bastion может запросить `mobile_registry_reconcile` с `instance_id` и `registry_generation`. [Фикстура расширения](https://github.com/ShafranovKirill/delivest-bastion/blob/2724aec/bastion/test/bastion_web/channels/node_channel_test.exs).

Событие `bootstrap_credentials` передаёт `instance_id`, `placement_revision`, `admin_login` и `admin_password`. Bastion шифрует секрет до подтверждения `bootstrap_credentials_ack` с ID и ревизией размещения. Повтор того же значения получает подтверждение. Устаревшее размещение и конфликт значения возвращают `invalid_bootstrap_credentials`. В примерах используются только поля сообщения. [Проверка записи и маскирования](https://github.com/ShafranovKirill/delivest-bastion/blob/2724aec/bastion/test/bastion_web/channels/node_channel_test.exs).

## Записи журналов

| Данные | Agent | Node |
|---|---|---|
| Файл | `<data_dir>/commands/<sha256(id)>.json` | `<state_dir>/operations/<sha256(operation_id)>.json` |
| Перед запуском | `id`, `action`, `fingerprint`, `state: running`, `started_at` | `operation_id`, `action`, `instance_id`, `placement_revision`, `fingerprint`, `state: running`, `started_at` |
| После исполнения | `state: complete`, `ok`, `output`, `finished_at` | `state: complete`, `status`, `result`, `finished_at` |
| Повтор | Совпадающие ID и отпечаток возвращают сохранённый результат. Незавершённое действие возвращает прерывание. Изменённые аргументы с тем же ID отклоняются. | Совпадающие ID и отпечаток возвращают сохранённый результат. При незавершённом или неопределённом исходе Node сверяет фактическое состояние. Подмена цели или ревизии отклоняется. |
| Сторона Bastion | `commands` хранит один итог с запрошенным действием, инициатором и выводом. | `node_operations` хранит одну операцию, подтверждение начала, прогресс и итог, привязанные к ID и ревизии размещения. |

[Журнал Agent](https://github.com/ShafranovKirill/delivest-agent/blob/2c4ed78/lib/delivest_agent/command_journal.ex) · [Журнал Node](https://github.com/ShafranovKirill/delivest-node/blob/d3ae4e6/lib/delivest_node/journal.ex) · [Хранение операций Bastion](https://github.com/ShafranovKirill/delivest-bastion/blob/2724aec/bastion/lib/bastion/nodes.ex).

## Как повторить проверку

Из каталога каждого приложения запустить его сценарии ExUnit. Для Bastion указать адрес локальной PostgreSQL через `TEST_DB_HOST` и `TEST_DB_PORT`. Фикстуры используют тестовую запись франшизы, имитаторы Docker и временные файлы журналов.

| Каталог | Команда | Наблюдаемый результат |
|---|---|---|
| `delivest-bastion/bastion` | `mix test test/bastion_web/channels/instance_channel_test.exs test/bastion_web/channels/node_channel_test.exs` | Agent воспроизводит ожидающее обновление с выбранным релизом и сохраняет итог после переподключения. Node повторяет точный v1 payload команды `status` после разрыва, записывает прогресс и хранит один итог после двух подтверждённых результатов. |
| `delivest/agent` | `mix test test/delivest_agent/bastion_test.exs test/delivest_agent/command_journal_test.exs test/delivest_agent/full_backup_test.exs` | Slipstream фиксирует join, heartbeat, начало и результат команды. Журнал возвращает исход операции по тому же ID и блокирует повтор незавершённого действия. |
| `delivest-node` | `mix test test/channel_test.exs test/journal_test.exs` | Фиксируются маршрут WebSocket, повтор результата из файла, отказ для чужих node ID и ревизии, сверка неопределённого результата и повтор с обновлённым токеном резервной копии. |

Адресные прогоны дали 11 тестов Bastion, 30 тестов Agent и 10 тестов Node без падений. Для Bastion использовался seed `20209`. Штатный `mix precommit` Bastion на итоговом коммите `d6273d3` прошёл 306 тестов с seed `701966`.

## Проверка на локальной установке

5 декабря 2026 года три отдельных процесса подключились по локальному WebSocket к Bastion с тестовой PostgreSQL и имитатором Compose. Node получил тестовый доступ через штатную HTTP-регистрацию. Все три процесса завершились с кодом 0. Для следующих прогонов порядок событий и значения ниже можно сопоставить с результатами адресных тестов.

| Транспорт | Последовательность в трассировке | Состояние после завершения |
|---|---|---|
| Agent 0.1.0 | `phx_join` с `release_manifest_v1`, `heartbeat` с `running: null`, команда `restart`, `command_started` и `command_result` с одинаковым ID `fe48e8ad…` | Локальный JSON содержит `state: complete`, `ok: true`, `output: "done\n"`. В Bastion у той же команды `status: ok` и тот же вывод. |
| Node 0.4.1 | `phx_join` с `protocol_version: 1` и `mobile_registry_v1`, `mobile_registry_snapshot` с ревизией 1, `heartbeat`, команда `status` для `placement_revision: 1`, `command_ack`, `command_progress` со стадией `executing`, `command_result` с ID `c6690bb2…` | Локальный JSON содержит `state: complete`, `status: ok` и `result.status: running`. На стороне Bastion совпали ID, статус и полный объект результата с пятью сервисами Compose. |

Трассировка локальной установки содержит события, принятые Bastion, и записи обоих журналов. Ответы `ok` и `error` зафиксированы отдельными ChannelTest на тех же форматах.
