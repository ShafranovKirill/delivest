# Мобильное меню: результаты 26 ноября 2026

Сырые серии и дополнительные скриншоты доступны в [снимке каталога в Git](https://github.com/ShafranovKirill/delivest/tree/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance). В рабочей папке сохранены сводка, сравнения качества и финальный кадр.

Последующее изменение по выбору владельца: после загрузки видимых фото остальные догружаются в фоне по два с низким приоритетом. Новая серия из пяти парных прогонов: первое фото 1272→1227 мс, изображения в окне наблюдения 394171→675888 Б; без прокрутки загружаются все 30 уникальных фото вместо 6. Стартовый JS 305149→306770 Б, reload фотографий 0 Б. [До](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/background-before.json) · [После](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/background-after.json). Также добавлены перенос названия вне крестика и скелетон модалки. Проверки: 22 unit + 29 браузерных, типизация и сборка прошли; полный preflight/полный E2E не запускались. Состояние сохранено и отправляется в origin как есть по прямой просьбе владельца, продолжение — HANDOFF.md.

После приведённых замеров по просьбе владельца восстановлена исходная подробная пицца `product-placeholder.svg` с вращением 8 секунд. Эта визуальная правка добавляет отдельный SVG-запрос; серии ниже относятся к зафиксированному клиенту `7abe87a` до восстановления. Адаптивные фотографии сохранены. Перед интеграцией требуется адресный повтор сетевого замера.

Реализация и адресная приёмка завершены локально в `codex/menu-performance`. Интеграция в `develop`, CI на новых коммитах и production ещё не выполнялись. Исходное [ТЗ](https://app.notion.com/p/42431ec95e448156979ffee7d4d6b075).

## Условия и исходники

База `delivest_f01_demo_perf_20261126` скопирована без изменения исходной в отдельную `delivest_menu_perf_20261126`. `/demo-center`: 5 категорий, 31 карточка, 6 историй; те же реальные фото и локальный S3. Все браузерные серии: production Vite через Nginx с SSI и gzip, Chromium 141, 390×844, DPR 1, 10/2 Мбит/с, задержка 80 мс, SW заблокирован, без CPU throttling, до 2,5 с после первой карточки. Пять новых контекстов на этап, каждый с холодным входом и reload. Серверный кеш и браузерный кеш измерялись отдельно.

До: parent `fa009a2`, client `6311b18`, server `b1789eb`. После: client `7abe87a` (код `ba78122` + lockfile), server `a026cdd`. Полные SHA и описание промежуточной сборки — [summary.json](results/summary.json). Промежуточный клиент — `47891b6` со статическими импортами обеих модалок; серверные варианты и SQL-оптимизация уже включены. Вклад SQL измерен отдельно; браузерные серии используют прогретый прикладной кеш.

## Пять парных браузерных прогонов

| Медиана | До: холодно / reload | Фото и скелетоны: холодно / reload | Финал: холодно / reload |
| --- | ---: | ---: | ---: |
| Все HTTP, Б | 3037460 / 9847 | 760870 / 11200 | 757296 / 11235 |
| Изображения, Б | 2667063 / 318 | 387515 / 0 | 387515 / 0 |
| JavaScript по сети, Б | 307526 / 369 | 308733 / 369 | 305306 / 369 |
| Первая карточка, мс | 1053 / 437 | 1025 / 412 | 1058 / 415 |
| Первое настоящее фото, мс | 2033 / 502 | 1199 / 441 | 1236 / 443 |
| LCP, мс | 1172 / 784 | 1472 / 440 | 1520 / 436 |
| CLS | 1.2938200728092016e-05 / 0 | 1.2938200728092016e-05 / 0 | 1.2938200728092016e-05 / 0 |

Холодные изображения сократились на 85.47%, весь трафик — на 75.07%. Первое реальное фото ускорилось на 797 мс. Холодная карточка практически без изменения: +5 мс; её ускорение не заявляется. В исходной серии LCP был SVG-плейсхолдером, после — реальным фото; рост LCP отражает смену элемента и не заменяет сравнение времени настоящего фото.

Все 30 основных навигаций: 2 API GET, 1 WebSocket с 101, 0 page errors и 0 HTTP/failed requests. При reload фото передают 0 Б. Из 12 загруженных исходных фото блюд (8 ниже экрана) осталось 6 (2 ниже экрана, y=1030); дальние категории ждут приближения. Для блюд зона 500 px, истории сохраняют 1250 px. Прямой переход к категории проверен с контролем появления img.

У каждого этапа сохранены все запросы, статусы, cache hit, LCP, CLS и фото: [до](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/before-browser.json), [промежуточно](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/media-stage-browser.json), [финал](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/final-browser.json).

| Финальный прогон | Карточка холодно / reload, мс | Фото холодно / reload, мс | LCP холодно / reload, мс |
| --- | ---: | ---: | ---: |
| 1 | 1133 / 405 | 1298 / 440 | 1720 / 432 |
| 2 | 1054 / 415 | 1229 / 443 | 1520 / 436 |
| 3 | 1071 / 403 | 1249 / 468 | 1524 / 724 |
| 4 | 1058 / 421 | 1236 / 477 | 1492 / 752 |
| 5 | 1050 / 419 | 1227 / 429 | 1516 / 420 |

## Качество, приоритет и модалки

На 30 прозрачных фото libvips подготовил 192/384/800 px без увеличения маленьких оригиналов. У всех 30 уменьшенных WebP сохранён alpha. Сравнены Q70/Q75/Q80 на тяжёлых фото; оставлен Q80 для деталей начинки и границ: цель трафика уже достигнута без дополнительного снижения качества. [Сравнение размеров](results/quality-comparison.png), [сравнение quality](results/quality-levels.png), [байты всех вариантов](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/media-sizes.json). Нативный выбор 192 при DPR1 и 384 при DPR2 подтверждён браузером; при ошибке варианта срабатывает legacy photo_url, размеры карточки сохраняются.

Для первого кандидата браузер сам повышает приоритет Low→High. В отдельном A/B (5 холодных прогонов) принудительный High дал 1223 мс вместо 1236 мс до фото, а LCP 1536 вместо 1528 мс на той же сборке до двух правок геометрии. Практический выигрыш не подтверждён; принудительный приоритет в продукт не добавлен. [Эксперимент](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/priority-high-browser.json).

Первый клик до готовых действий модалки: **61 → 229 мс** (5 холодных контекстов на сборку, после 2,5 с ожидания меню). Это цена загрузки отдельного чанка; pending-состояние появляется сразу и закрывается во время загрузки. Начальный JS сократился с 307526 до 305306 Б, т.е. на 2220 Б. [До](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/before-modal.json), [после](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/final-modal.json).

## Корзина и оформление

| Сценарий | Внешние иконки по сети до | Внешние иконки по сети после | Встроенные WebP после |
| --- | ---: | ---: | ---: |
| Непустая корзина → самовывоз → время | 1005998 Б, 3 запроса | 4998 Б, 1 запрос | 1348 + 1788 Б декодированного WebP |
| Непустая корзина → доставка → время | 1024900 Б, 3 запроса | 4998 Б, 1 запрос | 1654 + 1788 Б декодированного WebP |

Корзина 4672 Б обслуживается отдельным WebP; небольшие маски clock/courier/restaurant Vite встраивает в JS. Поэтому число внешних запросов падает до одного; встроенные байты не объявляются нулевым трафиком и входят в передаваемые скрипты. Четыре исходных файла: 1197199 Б PNG → 9462 Б WebP. Измерения отдельной одинаковой `/e2e` фикстуры: [до: самовывоз](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/icons-before-pickup.json), [до: доставка](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/icons-before-delivery.json), [после: самовывоз](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/icons-final-pickup.json), [после: доставка](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/icons-final-delivery.json). Внешний вид и платёжные/временные диалоги проверены на мобильном и десктопе.

## SQL и HTTP

| Обработчик | До: холодно / тепло | После: холодно / тепло |
| --- | ---: | ---: |
| SEO head | 1 / 0 | 1 / 0 |
| SEO content | 3 / 0 | 3 / 0 |
| Публичный bootstrap | 47 / 0 | 44 / 0 |
| Приватный bootstrap | 2 / 2 | 2 / 2 |
| Сумма четырёх | 53 / 2 | 50 / 2 |

По 3 повторения в каждом режиме, число публичных чтений одинаково во всех трёх. В первом холодном SEO head исходной серии есть одно дополнительное стартовое чтение (2 вместо 1); таблица показывает медианы. Два запроса стоп-листов переиспользуются и для декорации, и для границы срока действия; повторная проверка уже проверенного филиала убрана. Прогретый menu section: 200 с ETag, затем 304 без тела и 0 SQL. Приватный bootstrap сохраняет private, no-store; ответ 200 и новая ревизия после мутации покрыты интеграционными тестами, варианты проходят bootstrap/section/direct product.

[Сырые SQL до](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/before-sql.json) и [после](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/final-sql.json) включают запросы дочерних Cachex-процессов, таблицы, count, SQL time и queue time отдельно для каждого обработчика. JOIN-запрос учитывается в каждой затронутой таблице; суммы table_groups нельзя складывать как число уникальных SQL.

## Проверки и артефакты

- Независимый повтор корневым агентом: targeted mix precommit — 68 тестов, 0 ошибок; compile warnings-as-errors, формат, inventory и Credo strict прошли. Прежнее предупреждение Sandbox ownership фонового Revisions при тестовом старте сохраняется; тесты не упали.
- Vitest: 16/16 в product-route, product-loader, product-image-sources, menu-display-state; vue-tsc и production Vite build прошли.
- Финальный адресный Chromium: **19/19**, включая 14 сценариев меню, 2 сценария передачи иконок и 3 проверки оформления. Проверены сценарии задержки/ошибки/повтора/пустого меню, смены филиала, manifest refresh, category jump, direct product, позднего ответа/чанка, DPR1/2, ошибки фото. Геометрия фото скелетона совпадает с карточкой на 320/390/1280 px; reduced motion выключает shimmer; быстрый вход и reload не показывают скелетон ни в одном снятом кадре.
- Три LHCI collect и warn-only assert прошли на отдельной `/e2e` фикстуре: LCP около 4420 мс с дефолтной симуляцией Lighthouse, CLS 0–0.00001288, script 305306 Б, image 18101 Б. Это другой профиль, его нельзя смешивать с браузерной серией demo. [Численные результаты](https://github.com/ShafranovKirill/delivest/blob/fe63565b7534a6b85a05f009014270abe0ae4add/docs/tasks/menu-performance/results/lighthouse.json). Воспроизводимость CI ещё предстоит проверить, поэтому hard gate не включён.
- Bundle visualizer реально установлен из lockfile и HTML/JSON-отчёты сгенерированы в client/artifacts/bundle. CI подготовлен к публикации этих артефактов вместе с LHCI, но новый workflow на GitHub ещё не запускался.

Записи и скриншоты: `artifacts/menu-performance/ui` (адресные UI сценарии), `artifacts/menu-performance/{before,media-stage,final}` (замеры), `artifacts/lighthouse/report` (HTML), `client/artifacts/bundle/report.html`. В Git сохраняются безопасные JSON и выбранные кадры, без trace response bodies или токенов.

## Воспроизведение

Использовать команды в [README](README.md). Для реальной demo-копии: запускать `scripts/menu-performance-server.exs` через `mix run --no-start`, только с локальной `DEV_DATABASE=delivest_menu_perf_*`; server всегда порт 4100. Nginx взять из nginx.client.conf, изменить listen на 3100 и upstream на 127.0.0.1:4100. Vite: VITE_PORT_WEB=3100 VITE_API_BASE_URL=http://localhost:4100; runtime env-config.js также должен указывать 4100. Старую сборку готовить из закреплённых исходных SHA.

Браузер: `node scripts/storefront-measure.mjs --url http://localhost:3100/demo-center --passes 5 --output artifacts/menu-performance/final --capture`. Первое открытие модалки: `node scripts/menu-modal-measure.mjs artifacts/menu-performance/final`. Генерация/quality: `MENU_MEDIA_OUTPUT=../artifacts/menu-performance/media mix run --no-start ../scripts/menu-performance-media.exs` из server с той же изолированной DEV_DATABASE.

Адресный UI с записями: `MENU_CAPTURE=1 pnpm --dir e2e exec playwright test --config playwright.menu-performance.config.ts --project=chromium --retries=0`. Для него отдельная заполненная `/e2e` база, DEV_S3_PORT=4100 и копирование четырёх файлов e2e/fixtures/menu-performance в server/priv/static/images как в workflow.

## Ограничения и следующий шаг

Данные относятся к локальному демо. Backfill в production не выполнялся. Возможен лишний S3-объект при удалении/замене исходника или сбое БД между успешным PUT и публикацией метаданных; битая ссылка не публикуется. Немедленный DELETE такого детерминированного ключа небезопасен для параллельного издателя; безопасная GC требует отдельного решения.

Всё сохранено локально; push, PR, merge, main и production не изменены. По команде «Пуш в Девелоп»: свежий fetch, проверка migration upgrade policy относительно последнего стабильного manifest, полный make preflight без PLAYWRIGHT_ARGS, PR и обязательные CI на финальном SHA.
