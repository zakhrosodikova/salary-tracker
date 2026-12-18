# Money Tracker

Личный финансовый трекер: статический фронтенд (`public/`) + Node.js API + SQLite.
Внешних зависимостей нет — используется встроенный модуль `node:sqlite` (нужен Node.js ≥ 22.13).

## Запуск

```powershell
npm start
```

Откройте http://localhost:3000. База создаётся автоматически в `data/tracker.db`.

Переменные окружения: `PORT` (по умолчанию 3000), `DB_FILE` (путь к файлу БД).

Тесты API: `npm test`.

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
server/   index.js (запуск), app.js (маршруты, статика), db.js (SQLite), validation.js, categories.js
public/   index.html, transactions.html, analytics.html, *.js, styles.css
test/     api.test.js
```

Данные, сохранённые ранее в localStorage браузера, при первом открытии страницы
автоматически переносятся в базу (только в том же origin, например http://localhost:3000).
