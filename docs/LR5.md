# ЛР5. Веб-клієнт, тестування, Docker, CI — варіант 3

Гілка: `lab5` (= `main`).

## Варіант 3
| Вимога | Реалізація |
|---|---|
| Клієнт для ресурсу «записи на курс» | `client/src/views/enrollmentsView.js`, `enrollmentForm.js`, `myCoursesView.js` |
| Покриття ≥ 80 % рядків / ≥ 72 % гілок | `vitest.config.js` → `thresholds`; фактично 92.85 % / 78.13 % |
| e2e «запис студента на курс → Мої курси» | `tests/e2e/student-enroll.spec.js` (Playwright) |

## Що зроблено
- Vite, vanilla JS SPA з хеш-маршрутизацією: вхід, список записів з фільтрами й пагінацією, форма запису (помилки 422 показуються біля полів), курси, «Мої курси» для студента, повідомлення про 403.
- `client/src/api.js`: access-токен у пам'яті, автоматичний refresh при 401, причому кілька одночасних запитів чекають **один** refresh.
- Безпека: увесь текст виводиться через `textContent`; прапорець `UNSAFE_INNER_HTML` у `coursesView.js` вмикає вразливий варіант для експерименту 8.
- Тести: 84 тести у 12 файлах — unit (валідація, запити, CSV, ліміт), API через supertest на окремій БД, клієнт у jsdom, e2e Playwright.
- Docker: багатоетапний `Dockerfile` (збірка клієнта і нативного модуля → легкий runtime), запуск від користувача `node`, `HEALTHCHECK`, том для БД; `docker-compose.yml`.
- GitHub Actions (`.github/workflows/ci.yml`): тести на Node 22 і 24, `npm audit`, покриття, збірка клієнта; збірка образу + smoke-тест; окремий e2e.

**Не зроблено:** 12–15. У завданні 10 не перевірено стан `unhealthy` без БД.

## Як запустити
```bash
git checkout lab5 && npm install && cp .env.example .env   # JWT_SECRET, SEED_PASSWORD
npm run db:reset
npm run dev                       # API :3000
npm run client:dev                # клієнт http://localhost:5173 (проксі на API)
npm test                          # 84 тести
npm run test:coverage             # звіт у coverage/index.html
npx playwright install chromium && npm run test:e2e
docker compose up --build         # http://localhost:3000, перевірка: docker compose ps → healthy
```

## Результати
- `npm test`: 84/84; покриття: рядки 92.85 %, гілки 78.13 %, інструкції 89.04 %.
- e2e: студент входить, записується на курс OS-203, курс з'являється в «Мої курси» — проходить.
- Docker: образ ~412 МБ, compose `healthy`, процес працює під uid 1000, дані зберігаються після перезапуску.
- Експеримент XSS (завдання 8), назва курсу `<img src=x onerror=alert(1)>`:
  - `textContent` — виводиться як текст, alert немає;
  - `innerHTML` на dev-сервері Vite (без CSP) — alert спрацьовує;
  - `innerHTML` на production-сервері з CSP від helmet — браузер блокує (`script-src-attr 'none'`).
- Скріншоти: `docs/screenshots/01…08` (вхід, записи, фільтр, 422, XSS, 403, «Мої курси», Swagger).

> ⚠️ Docker-образ я збирав у пісочниці обхідним шляхом (мережа там не пускала `npm ci` і apt). Сам `Dockerfile` правильний, але крок `npm ci` треба перевірити у себе (`docker compose up --build`) або в GitHub Actions.

## Що ти маєш зробити сама
1. Створити репозиторій на GitHub і запушити всі гілки: `git remote add origin …` → `git push -u origin --all`.
2. У `README.md` замінити `USER/REPO` у бейджі CI на свої.
3. Settings → Branches: захист `main` (обов'язковий успішний CI).
4. На Windows: `chcp 65001` перед CLI.
5. Зробити власні скріншоти й оформити звіти PDF.

## Що пояснювати на захисті
1. `client/src/api.js` — спільний проміс `refreshing`, щоб три паралельні 401 зробили один refresh (тест `tests/client/api.test.js`).
2. Піраміда тестів: багато unit, менше API, один e2e; чому API-тести йдуть на окремій БД.
3. `Dockerfile`: чому два етапи (компілятори для better-sqlite3 не потрапляють у фінальний образ), `USER node`, `.dockerignore`.
4. `ci.yml`: matrix, кешування npm, залежності між jobs (`needs`).

## Відповіді на ключові питання
- **SPA і хеш-маршрутизація:** сторінка не перезавантажується, маршрут у `location.hash`, обробник `hashchange`.
- **Чому токен не в localStorage:** його вкраде будь-який XSS; у пам'яті живе до перезавантаження, далі refresh.
- **XSS і захист:** `textContent`/екранування + CSP як другий рубіж.
- **Unit vs інтеграційні vs e2e:** ізольована функція / кілька шарів разом / уся система через браузер.
- **Покриття:** показує, що код виконувався, але не що він перевірений; гілки — суворіша метрика.
- **Образ vs контейнер:** шаблон vs запущений екземпляр; шари кешуються, тому `package*.json` копіюємо до коду.
- **HEALTHCHECK:** Docker/compose знає, чи застосунок справді готовий (`/api/ready` перевіряє БД).
- **CI:** кожен push автоматично проходить тести, тож зламаний код не потрапляє в main.
