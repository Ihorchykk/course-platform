# Платформа обліку навчальних курсів · варіант 3

Наскрізний проєкт лабораторних робіт № 1–5 з дисципліни «Технології розробки програмних платформ».
Потрібен Node.js 22 LTS або новіший.

<!-- Після надсилання на GitHub замініть USER/REPO на свій репозиторій -->
![CI](https://github.com/USER/REPO/actions/workflows/ci.yml/badge.svg)

## Гілки репозиторію

| Гілка | Стан проєкту | Пояснення і захист |
|---|---|---|
| `lab1` | консольна утиліта, JSON-сховище | [docs/LR1.md](docs/LR1.md) |
| `lab2` | + події, потоковий імпорт/експорт CSV, звіти | [docs/LR2.md](docs/LR2.md) |
| `lab3` | + REST API на Express 5 | [docs/LR3.md](docs/LR3.md) |
| `lab4` | + SQLite, автентифікація, ролі | [docs/LR4.md](docs/LR4.md) |
| `lab5`, `main` | + веб-клієнт, тести, Docker, CI | [docs/LR5.md](docs/LR5.md) |

Кожна лабораторна – окремий коміт; `git checkout lab2` повертає проєкт до стану ЛР2.

## Індивідуальний варіант 3

| Робота | Що задано варіантом |
|---|---|
| ЛР1 | поле курсу `hours` (ціле 30–240), поле студента `scholarship` (boolean), фільтр «курси викладача за частиною ПІБ», показник «частка записів без оцінки», генератор: 80 студентів, seed 103 |
| ЛР2 | роздільник – табуляція, імпорт `enrollments`, звіт «динаміка записів за днями», паралельність 2, файл 200 тис. рядків |
| ЛР3 | вкладений ресурс `GET /courses/{id}/grades`, фільтр `grade_min`/`grade_max`, сортування `-enrolledAt`, `RATE_LIMIT=150` |
| ЛР4 | стовпець `archivedAt` (м'яке видалення), пароль ≥ 12 символів з літерою і цифрою, транзакція «архівування курсу разом із записами», архівні курси бачить лише адміністратор |
| ЛР5 | клієнт для ресурсу «записи на курс», покриття 80 % рядків / 72 % гілок, e2e «запис студента на курс і відображення в розділі "Мої курси"» |

## Швидкий старт (стан ЛР5)

```bash
npm ci
cp .env.example .env            # заповніть JWT_SECRET і SEED_PASSWORD
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"   # секрет для JWT_SECRET
npm run db:reset                # міграції + початкові дані
npm run dev                     # API: http://127.0.0.1:3000/api, документація: /api/docs
npm run client:dev              # клієнт: http://localhost:5173 (в іншому терміналі)
npm test                        # 84 тести; npm run test:coverage – з покриттям
```

Навчальні облікові записи (пароль – значення `SEED_PASSWORD` з `.env`):

| Email | Роль |
|---|---|
| admin@univ.edu.ua | адміністратор |
| o.kovalenko@univ.edu.ua | викладач (курси TRPP-301, OOP-102) |
| a.petrenko@stud.univ.ua | студент (id=1) |

У Windows для кирилиці в консолі виконайте `chcp 65001`.

## Структура

```
src/cli.js                    CLI: розбір аргументів, коди виходу
src/commands/                 команди CLI (CRUD, import/export/report)
src/services/entityService.js бізнес-логіка, правила цілісності (ЛР4 – над SQLite)
src/services/authService.js   вхід, ротація токенів, користувачі (ЛР4)
src/services/query.js         фільтри --where і сортування
src/models/schemas.js         декларативні схеми і валідація
src/models/variant.js         параметри варіанта 3
src/csv/ importers/ exporters/ reports/ events/   потоки, імпорт, звіти, шина подій (ЛР2)
src/http/                     Express: app, маршрути, middleware, zod, OpenAPI (ЛР3–ЛР4)
src/db/ migrations/ seeds/    Knex, міграції, наповнення (ЛР4)
client/                       веб-клієнт на ES-модулях + Vite (ЛР5)
tests/                        unit, api (Supertest), client (jsdom), e2e (Playwright)
scripts/                      seed, генератор CSV, вимірювання, демонстрації
```

## Коди виходу CLI

| Код | Значення |
|---|---|
| 0 | успіх |
| 1 | неочікувана помилка |
| 2 | неправильні аргументи |
| 3 | помилка валідації |
| 4 | запис не знайдено |
| 5 | конфлікт (є залежні записи) |
| 130 | операцію скасовано (Ctrl+C) |
