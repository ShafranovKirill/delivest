---
applies_to: "**"
read_when: "Подготовка локальной среды"
---

# Подготовка локальной среды

В корне сверить `git submodule status` и `git ls-tree HEAD server client`. Знак + означает расхождение, сначала выяснить владельца изменений. Не сбрасывать подмодуль. В server нужны Elixir/OTP, зависимости Mix и отдельная тестовая PostgreSQL, в client — Node и pnpm по package.json и lock. Проверить `cd server && mix deps` и отдельно `cd client && pnpm --version`. На ревью убедиться, что нет production URL, секретов в логах и живых отправок. CI готовит свою БД, контроль локальной конфигурации остаётся ручным.
