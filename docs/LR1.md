# ЛР1. Консольна утиліта (CLI) + JSON-сховище — варіант 3

Гілка: `lab1`. Node.js ≥ 22, жодних фреймворків для CLI (лише `node:util.parseArgs`).

## Що вимагає варіант 3 і де це в коді

| Вимога | Реалізація |
|---|---|
| `courses.hours` — ціле 30–240, обов'язкове | `src/models/variant.js` → `VARIANT_FIELDS.courses` |
| `students.scholarship` — boolean, обов'язкове | там само, `VARIANT_FIELDS.students` |
| Фільтр «курси викладача за частиною ПІБ» | `list courses --teacher <частина ПІБ>` (`src/commands/index.js`) |
| Статистика «частка записів без оцінки» | `stats` → поле `ungradedShare` (`computeStats`) |
| Генератор: 80 студентів, seed 103 | `npm run seed` (`scripts/seed.js`) |

## Що зроблено
- Команди `list/get/add/update/remove/stats/help`, сутності teachers, courses, students, enrollments.
- Декларативні схеми (`src/models/schemas.js`): типи string, integer, number, boolean, enum, date, array; перевірка, приведення типів з рядка (`--set hours=60` → число), нормалізація.
- Фільтри `--where` з операторами `= != >= <= > < ~=` і `=null`, сортування за кількома полями (`--sort semester,-credits`) з українським алфавітом (`Intl.Collator("uk")`), пагінація, `--fields`, `--json`.
- Зв'язки: не можна записати неіснуючого студента на курс; видалення курсу з записами → конфлікт (код 5) або `--cascade`.
- Атомарний запис JSON (тимчасовий файл + rename), щоб файл не пошкодився при збої.
- Коди виходу 0/1/2/3/4/5/130, підтвердження перед видаленням, Ctrl+C → 130.
- Детермінований генератор даних (однаковий seed → однаковий файл, перевірено sha256).

**Не зроблено** (додаткові завдання): 11 (імпорт/експорт JSON), 12 (інтерактивний режим), 14, 15.

## Як запустити й показати
```bash
git checkout lab1 && npm install
npm run seed                                   # 80 студентів, seed 103, друкує sha256 файлів
node src/cli.js list courses --sort -hours --fields code,title,hours
node src/cli.js list courses --teacher коваль   # частина ПІБ, без урахування регістру
node src/cli.js list students --where scholarship=true --where year>=3
node src/cli.js list enrollments --where grade=null --limit 5
node src/cli.js stats                           # ungradedShare ≈ 45.8 % (11 із 24) на еталонних даних
node src/cli.js add courses --set code=X-1 --set title=Тест --set hours=10; echo $?   # 3 – валідація (hours < 30)
node src/cli.js get courses 9999; echo $?       # 4 – не знайдено
node src/cli.js remove courses 1; echo $?       # 5 – є записи (або --cascade)
node src/cli.js list courses --page abc; echo $? # 2 – неправильні аргументи
```
Повторний `npm run seed` дає ті самі хеші — це доказ детермінованості.
На Windows перед запуском: `chcp 65001`, щоб кирилиця відображалась правильно.

## Що пояснювати на захисті
1. `src/models/schemas.js` — чому схема декларативна: одна схема і для перевірки, і для приведення типів, і (далі в ЛР3) для zod/OpenAPI.
2. `src/services/query.js` — розбір умов `--where`, порядок операторів у регулярному виразі (`>=` перед `>`), компаратор з `Intl.Collator`.
3. Атомарний запис: `writeFile(tmp)` → `rename(tmp, file)`; rename атомарний у межах однієї ФС.
4. Коди виходу і класи помилок (`src/utils/errors.js`): помилка несе код, `cli.js` перетворює його в `process.exitCode`.

## Відповіді на ключові питання
- **ESM vs CommonJS.** `"type": "module"`, `import/export`, статичний аналіз, top-level await; `__dirname` → `import.meta.dirname`.
- **Навіщо коди виходу.** Щоб скрипти/CI розуміли результат без розбору тексту (`&&`, `$?`).
- **parseArgs.** Вбудований розбір аргументів: типи опцій, `multiple: true` для повторюваних `--where`, `strict` кидає помилку на невідому опцію.
- **Чому не `fs.writeFileSync` прямо у файл.** Збій посередині залишить обрізаний JSON; атомарний rename — або старий, або новий файл.
- **Асинхронність fs.** `fs/promises` не блокує цикл подій; sync-версії допустимі лише при старті.
- **Детермінований генератор.** Власний PRNG (mulberry32) з seed, а не `Math.random`, тож дані відтворювані.
- **Чому `Intl.Collator("uk")`.** Звичайне порівняння рядків ставить «є», «і», «ї», «ґ» не на свої місця.
