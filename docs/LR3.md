# ЛР3. REST API на Express 5 — варіант 3

Гілка: `lab3` (дані ще в JSON-файлах).

## Варіант 3
| Вимога | Реалізація |
|---|---|
| `GET /courses/{id}/grades` | статистика оцінок курсу + розподіл за шкалою ECTS (`courseGrades`) |
| Фільтри `grade_min` / `grade_max` | `RANGE_FILTERS` у `src/models/variant.js`, для `/enrollments` |
| Сортування за замовчуванням `-enrolledAt` | `DEFAULT_SORT.enrollments` |
| `RATE_LIMIT=150` | `.env.example`, `express-rate-limit` у `src/http/app.js` |

## Що зроблено
- Express 5 (асинхронні помилки ловляться автоматично), шари routes → controllers → services; той самий `entityService` що і в CLI.
- Валідація zod 4, схеми генеруються з декларативних схем ЛР1 (`src/http/schemas.js`).
- Помилки у форматі RFC 9457 (`application/problem+json`), без stack trace у відповіді; `requestId` у заголовку і в журналі.
- Коди: 200, 201 + `Location`, 204, 400, 404, 409, 412, 413, 415, 422, 429, 500.
- ETag + `If-Match` → 412 при застарілій версії (оптимістичне блокування); `If-None-Match` → 304.
- Пагінація, фільтри, сортування через query; helmet, CORS, обмеження розміру тіла, rate limit.
- OpenAPI 3.1 (`src/http/openapi.js`), Swagger UI на `/api/docs`; специфікація проходить `redocly lint` без помилок.
- Graceful shutdown (SIGINT/SIGTERM: перестати приймати з'єднання, дочекатися поточних).
- Завдання 11: експеримент «втрачене оновлення» з м'ютексом `withLock`.
- `requests.http` — готові запити для VS Code REST Client.

**Не зроблено:** 9 (Postman/newman), 10 (CSV через HTTP), 12–15.

## Як запустити
```bash
git checkout lab3 && npm install && cp .env.example .env
npm run dev                         # http://127.0.0.1:3000, Swagger: /api/docs
curl -i "localhost:3000/api/courses?sort=-hours&limit=3"
curl -i "localhost:3000/api/enrollments?grade_min=90&grade_max=100"
curl -s localhost:3000/api/courses/1/grades | jq
curl -i -X POST localhost:3000/api/courses -H 'Content-Type: application/json' -d '{"code":"X","title":"T","hours":10}'   # 422
curl -i localhost:3000/api/courses/1          # запам'ятати ETag
curl -i -X PATCH localhost:3000/api/courses/1 -H 'If-Match: "старий"' -H 'Content-Type: application/json' -d '{"hours":60}'  # 412
node scripts/lost-update.js                   # з блокуванням: втрачено 0 із 200
DISABLE_LOCK=true node scripts/lost-update.js # без блокування: втрачено ~178 із 200
```

## Результати
- Усі перелічені коди перевірено curl; 500 повертає лише `requestId`, а stack є в журналі.
- Втрачене оновлення (200 одночасних POST, 3 повтори): з `withLock` — 0 втрат, без — 178 із 200. Причина: кожен запит читає файл, додає запис і перезаписує файл; між читанням і записом інші запити встигають записати свої версії.

## Що пояснювати на захисті
1. `src/http/middleware/errorHandler.js` — як клас помилки перетворюється на problem+json.
2. `src/http/middleware/etag.js` + `update(..., precondition)` — порівняння версії перед записом.
3. `src/http/routes/entityRouter.js` — один генеричний роутер на всі сутності.
4. `withLock` — черга промісів на ключ; чому це працює лише в одному процесі (для кількох потрібна БД — ЛР4).

## Відповіді на ключові питання
- **REST:** ресурси й іменники в URL, HTTP-методи як дії, stateless, коди стану.
- **Ідемпотентність:** GET, PUT, DELETE — так; POST — ні; PATCH — не гарантовано.
- **PUT vs PATCH:** повна заміна vs часткова зміна.
- **400 vs 422:** синтаксично неправильний запит vs дані не пройшли бізнес-валідацію.
- **409 vs 412:** конфлікт стану (дублікат коду) vs не виконалась передумова `If-Match`.
- **Middleware:** функція `(req, res, next)`; порядок реєстрації = порядок виконання; обробник помилок має 4 аргументи.
- **CORS:** браузер блокує відповіді з іншого origin, якщо сервер не дозволив; preflight `OPTIONS`.
- **Rate limit:** захист від перевантаження/перебору; 429 + `Retry-After`.
