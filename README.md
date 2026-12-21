# Money Tracker

**Демо: https://salary-tracker-swart.vercel.app**

Личный финансовый трекер: статический фронтенд (`public/`) + Node.js API + база SQLite.
База — локальный файл SQLite (разработка) или облачная [Turso](https://turso.tech) (production на Vercel).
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
| `TURSO_DATABASE_URL`  | Только production: URL базы Turso (`libsql://...`). Локально не задавать |
| `TURSO_AUTH_TOKEN`    | Только production: токен Turso (обязателен вместе с URL)        |
| `PORT`                | Порт сервера, по умолчанию 3000                                 |
| `TRUST_PROXY`         | `true` за обратным прокси (берёт IP из `X-Forwarded-For`)       |
| `DB_FILE`             | Путь к локальной базе (только без `TURSO_DATABASE_URL`)         |

Тесты: `npm test`.

## Turso (только для production)

Локально приложение **не** подключается к Turso: без переменных `TURSO_*` используется файл `data/tracker.db`.
Облачная база [Turso](https://turso.tech) (libSQL) нужна только на хостинге, где нет постоянной файловой системы:
`TURSO_DATABASE_URL` и `TURSO_AUTH_TOKEN` задаются в настройках проекта на Vercel
(Settings → Environment Variables) и **не** добавляются в локальный `.env`.

Чтобы разово перенести локальную базу в Turso, передайте переменные только на время команды:

```powershell
$env:TURSO_DATABASE_URL = "libsql://<db>-<org>.turso.io"
$env:TURSO_AUTH_TOKEN = "<токен>"
npm run migrate:turso
Remove-Item Env:TURSO_DATABASE_URL, Env:TURSO_AUTH_TOKEN
```

## Деплой на Vercel

Проект уже настроен для Vercel: статика из `public/` раздаётся CDN, а все запросы `/api/*`
обрабатывает одна функция `api/index.js` (тот же код, что и в `npm start`). Настройки — в `vercel.json`.

```powershell
vercel link
vercel env add TURSO_DATABASE_URL production
vercel env add TURSO_AUTH_TOKEN production --sensitive
vercel deploy --prod
```

Переменные `TURSO_DATABASE_URL` и `TURSO_AUTH_TOKEN` обязательны: на Vercel нет постоянной файловой системы,
поэтому локальный SQLite-файл там не работает. Лимит попыток входа хранится в памяти функции и
действует в пределах одного экземпляра.

## Аккаунты

Регистрация и вход по email + пароль (от 8 символов). Пароли хранятся только в виде хеша scrypt,
сессия — случайный токен в `HttpOnly`-cookie (`SameSite=Lax`, 30 дней; в базе лежит только его SHA-256).
Каждый пользователь видит и меняет **только свои** операции. Попытки входа ограничены по частоте.

**Старые данные.** Операции, созданные до появления аккаунтов (без владельца), достаются
**первому** зарегистрированному аккаунту. Поэтому первую регистрацию на базе со старыми данными
делайте сами — своим аккаунтом.

За обратным прокси (Render, Railway, nginx) задайте `TRUST_PROXY=true`, чтобы лимит попыток считался по реальному IP,
и отдавайте сайт по HTTPS — тогда cookie получает флаг `Secure`.

## API

Все маршруты `/api/transactions*` и `/api/categories` требуют входа (иначе `401`).

| Метод  | Путь                        | Описание                                                                 |
|--------|-----------------------------|--------------------------------------------------------------------------|
| POST   | `/api/auth/register`        | `{ email, password }` → 201, ставит cookie сессии; 409 если email занят  |
| POST   | `/api/auth/login`           | `{ email, password }` → 200 + cookie; 401 при неверных данных, 429 при частых попытках |
| POST   | `/api/auth/logout`          | Завершает сессию → 204                                                    |
| GET    | `/api/auth/me`              | Текущий пользователь `{ user: { id, email } }` или 401                   |
| GET    | `/api/transactions`         | Свои операции (новые первыми). Фильтры: `month=YYYY-MM`, `type`, `category`, `search` |
| POST   | `/api/transactions`         | Создать: `{ type, amount, category, date, note? }` → 201                  |
| DELETE | `/api/transactions/:id`     | Удалить свою операцию → 204, или 404                                      |
| POST   | `/api/transactions/import`  | Импорт массива `{ transactions: [...] }` в свой аккаунт (дубликаты по `id` пропускаются) |
| GET    | `/api/categories`           | Допустимые категории доходов и расходов                                   |

Суммы хранятся в базе целыми копейками (`amount_cents`), в API отдаются в рублях.

## Структура

```
server/   index.js (запуск), app.js (маршруты, статика), auth.js (пароли, сессии), db.js (libSQL: Turso / файл), config.js, validation.js, categories.js
scripts/  migrate-to-turso.js (перенос локальной базы в Turso)
public/   index.html, transactions.html, analytics.html, login.html, register.html, *.js, styles.css
test/     api.test.js
```

Данные, сохранённые ранее в localStorage браузера, при первом открытии страницы
автоматически переносятся в базу (только в том же origin, например http://localhost:3000).
