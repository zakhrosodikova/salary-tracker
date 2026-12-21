# Money Tracker

Личный финансовый трекер: статический фронтенд (`public/`) + Node.js API + база SQLite.
База — либо локальный файл (по умолчанию), либо облачная [Turso](https://turso.tech) (libSQL).
Нужен Node.js ≥ 22.13.

## Запуск локально

```powershell
npm install
npm start
```

Откройте http://localhost:3000. Без настроек база создаётся в `data/tracker.db`.

Переменные окружения (можно положить в файл `.env`, пример — `.env.example`):

| Переменная            | Описание                                                        |
|-----------------------|-----------------------------------------------------------------|
| `TURSO_DATABASE_URL`  | URL базы Turso (`libsql://...`). Если пусто — локальный файл     |
| `TURSO_AUTH_TOKEN`    | Токен доступа к базе Turso (обязателен вместе с URL)            |
| `PORT`                | Порт сервера, по умолчанию 3000                                 |
| `DB_FILE`             | Путь к локальной базе (только без `TURSO_DATABASE_URL`)         |

Тесты: `npm test`.

## Подключение Turso

1. Откройте https://app.turso.tech и войдите (например, через GitHub).
2. Нажмите **Create Database**, введите имя (например, `finance-tracker`), выберите ближайший регион, создайте.
3. На странице базы скопируйте **URL** вида `libsql://finance-tracker-<ваш-логин>.turso.io`.
4. На той же странице нажмите **Generate Token** (создание токена доступа), оставьте права на чтение и запись и скопируйте токен — он показывается один раз.
5. В папке проекта скопируйте `.env.example` в `.env` и вставьте значения:
   ```
   TURSO_DATABASE_URL=libsql://finance-tracker-<ваш-логин>.turso.io
   TURSO_AUTH_TOKEN=<токен>
   ```
6. (Необязательно) Перенесите существующие данные из `data/tracker.db` в Turso:
   ```powershell
   npm run migrate:turso
   ```
   Скрипт можно запускать повторно — дубликаты пропускаются.
7. Запустите `npm start` — в логе появится `Database: Turso (...)`. Таблица создаётся автоматически.

Файл `.env` в git не попадает. На хостинге (Render, Railway, VPS и т.п.) задайте те же переменные
`TURSO_DATABASE_URL` и `TURSO_AUTH_TOKEN` в настройках окружения, команда запуска — `npm start`.
Это обычный Node.js-сервер, для serverless-платформ (например, Vercel) его нужно адаптировать.

## API

| Метод  | Путь                        | Описание                                                                 |
|--------|-----------------------------|--------------------------------------------------------------------------|
| GET    | `/api/transactions`         | Список (новые первыми). Фильтры: `month=YYYY-MM`, `type`, `category`, `search` |
| POST   | `/api/transactions`         | Создать: `{ type, amount, category, date, note? }` → 201                  |
| DELETE | `/api/transactions/:id`     | Удалить → 204, или 404                                                    |
| POST   | `/api/transactions/import`  | Импорт массива `{ transactions: [...] }` (дубликаты по `id` пропускаются) |
| GET    | `/api/categories`           | Допустимые категории доходов и расходов                                   |

Суммы хранятся в базе целыми копейками (`amount_cents`), в API отдаются в рублях.

## Структура

```
server/   index.js (запуск), app.js (маршруты, статика), db.js (libSQL: Turso / файл), config.js, validation.js, categories.js
scripts/  migrate-to-turso.js (перенос локальной базы в Turso)
public/   index.html, transactions.html, analytics.html, *.js, styles.css
test/     api.test.js
```

Данные, сохранённые ранее в localStorage браузера, при первом открытии страницы
автоматически переносятся в базу (только в том же origin, например http://localhost:3000).
