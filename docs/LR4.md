# ЛР4. SQLite + Knex, міграції, транзакції, JWT, ролі — варіант 3

Гілка: `lab4`. Дані переїхали з JSON у SQLite (`data/courses.db`), CLI і REST працюють з тією самою БД.

## Варіант 3
| Вимога | Реалізація |
|---|---|
| М'яке видалення `archivedAt` | міграція `migrations/20260901000003_archived_at.js` (курси й записи) |
| Пароль ≥ 12 символів, літера + цифра | `src/auth/passwords.js` (+ ≤ 72 байти для bcrypt, не дорівнює email) |
| Транзакція «архівування курсу із записами» | `archiveCourse` у `src/services/entityService.js`: `DELETE /api/courses/:id` архівує курс і всі його активні записи разом; `POST /api/courses/:id/restore` повертає |
| Архівні курси бачить лише admin | `list` додає `whereNull("archivedAt")` для не-admin; `GET` архівного курсу не-admin → 403 + запис у журнал |

## Що зроблено
- Knex + better-sqlite3: пул з 1 з'єднання, WAL, зовнішні ключі, власні функції `ulower`/`uk_key` для пошуку без регістру й сортування за українським алфавітом.
- Міграції з `up`/`down` (домен, користувачі й токени, archivedAt), сид з тими самими даними, що в ЛР1 (статистика збігається).
- Транзакції та savepoint-и: масове створення (`createMany`) — помилковий рядок відкочує лише свій savepoint; `--dry-run` — відкат усієї транзакції.
- Унікальні/зовнішні ключі БД перетворюються на 409/422 (`src/db/dbErrors.js`).
- Автентифікація: bcrypt (12 раундів), access JWT HS256 (15 хв), refresh-токен з ротацією; повторне використання старого refresh → відкликаються **всі** токени користувача.
- Блокування після 5 невдалих входів на 15 хв; окремий rate limit на `/auth/login`.
- Ролі admin / teacher / student (матриця `ACCESS` у `src/http/routes/index.js`) + перевірки на рівні записів: викладач ставить оцінки лише на своїх курсах, студент бачить лише свої записи і `GET /api/my/courses`.
- Завдання 11: демонстрація SQL-ін'єкцій (`npm run demo:sqli`) — WHERE, UNION, LIKE, ORDER BY і як параметризація/білий список полів їх закриває.
- `npm audit` — 0 вразливостей, helmet.

**Не зроблено:** 9 (EXPLAIN / індекси з вимірюванням), 12–15; 10 — частково (лише npm audit і helmet).

## Як запустити
```bash
git checkout lab4 && npm install
cp .env.example .env     # заповнити JWT_SECRET (довгий випадковий рядок) і SEED_PASSWORD (≥12, літера+цифра), напр. Kursova-Parol-2026
npm run db:reset         # міграції + сид
npm run db:status
node scripts/db.js down && npm run db:migrate   # показати, що down/up працюють
npm run dev
```
Облікові записи (пароль = `SEED_PASSWORD`): `admin@univ.edu.ua` (admin), `o.kovalenko@univ.edu.ua` (teacher), `a.petrenko@stud.univ.ua` (student).

```bash
TOKEN=$(curl -s localhost:3000/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"admin@univ.edu.ua","password":"Kursova-Parol-2026"}' | jq -r .accessToken)
curl -i -X DELETE localhost:3000/api/courses/2 -H "Authorization: Bearer $TOKEN"   # курс + записи → archivedAt
curl -s localhost:3000/api/courses/2 -H "Authorization: Bearer $TOKEN"             # admin бачить
# увійти студентом і повторити GET → 403, у журналі є запис
curl -i -X POST localhost:3000/api/courses/2/restore -H "Authorization: Bearer $TOKEN"
npm run demo:sqli
```
Готові запити (вхід, ролі, архівування, слабкий пароль) — у `requests.http`.

## Перевірено
- Сценарії ролей: без токена 401, чужа роль 403, свої дані 200; токен з `alg=none` → 401.
- 6-та спроба входу після 5 невдалих → 401 навіть з правильним паролем.
- Повторний refresh → усі токени користувача відкликано.
- Слабкий пароль → 422 з поясненням.
- migrate → down → migrate без втрати тригера; сортування за алфавітом «А, Б, … Є, Ж, … І, Ї, Й».

## Що пояснювати на захисті
1. `archiveCourse` — чому все в одній `db.transaction`: або архівовані і курс, і записи, або нічого (параметр `failAfterEnrollments` у тесті імітує збій посередині й показує відкат).
2. `precondition(before, trx)` — помилка, яку ми зловили: всередині транзакції запит через `db`, а не `trx`, при пулі з 1 з'єднання зависає (deadlock).
3. `src/services/authService.js` — ротація refresh-токенів і виявлення повторного використання (зберігаємо хеш токена, а не сам токен).
4. `scripts/sqli-demo.js` — конкатенація рядка vs `?`-параметри; чому назви колонок для ORDER BY не можна параметризувати й потрібен білий список.

## Відповіді на ключові питання
- **Навіщо міграції:** версіонована схема БД у git, однакова в усіх, з відкатом.
- **ACID:** атомарність, узгодженість, ізоляція, довговічність; SQLite серіалізує записи.
- **Savepoint:** вкладена «підтранзакція», яку можна відкотити, не скасовуючи зовнішню.
- **М'яке vs жорстке видалення:** запис лишається з позначкою часу, можна відновити й зберегти історію; але треба фільтрувати всюди.
- **Чому bcrypt, а не sha256:** повільний за задумом і з сіллю, перебір дорогий.
- **Access vs refresh:** короткий токен без звернення до БД + довгий, що зберігається й відкликається.
- **401 vs 403:** не автентифікований vs автентифікований, але немає прав.
- **RBAC vs перевірка записів:** роль дає доступ до типу операції, а власність — до конкретного запису.
