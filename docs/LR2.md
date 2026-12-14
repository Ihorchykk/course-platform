# ЛР2. Потоки, CSV/TSV, події, звіти — варіант 3

Гілка: `lab2`.

## Варіант 3
| Вимога | Реалізація |
|---|---|
| Роздільник — табуляція (TSV) | `--delimiter tab` за замовчуванням для імпорту, `samples/enrollments.tsv` |
| Сутність імпорту — `enrollments` | `src/importers/importService.js` |
| Звіт «динаміка записів за днями» | `report daily` (`src/reports/reportService.js`) |
| Паралельність 2 | `createLimit(2)` у `buildReports`/`importAll` (`src/utils/limit.js`) |
| Обсяг 200 тис. рядків | `npm run gen:csv`, `npm run bench:import` |

## Що зроблено
- Власний потоковий парсер CSV (`src/csv/parse.js`) — `Transform` у objectMode, RFC 4180 (лапки, `""`, переноси рядків усередині поля), `StringDecoder` для UTF-8, що розірвана між чанками, BOM.
- Імпорт через `pipeline(...)` з `AbortSignal`: кожен рядок валідується схемою ЛР1; помилкові рядки збираються з номером рядка, решта — створюється; `--dry-run` лише перевіряє.
- Експорт (`src/exporters/exportService.js`) з BOM і `;` для Excel; генератор великого файлу поважає backpressure (`write()` → false → чекаємо `drain`).
- Шина подій `EventEmitter` (`src/events/bus.js`) і журнал аудиту у форматі JSON Lines (`src/events/auditLog.js`).
- Звіти courses/groups/daily у форматах md/csv/json, `report all` будує їх паралельно (ліміт 2) через `Promise.allSettled` з `AbortSignal.timeout`.
- `retry` з експоненційною затримкою, `--timeout`.
- Демонстрація циклу подій (`scripts/event-loop*.js`): порядок sync → nextTick → microtask → timers → check.

**Не зроблено:** додаткові завдання 11–15.

## Як запустити
```bash
git checkout lab2 && npm install
npm run import:sample        # dry-run: оброблено 6, можна створити 3, відхилено 3 (з номерами рядків і причинами)
node src/cli.js import enrollments --file samples/enrollments.tsv    # реальний імпорт
node src/cli.js export students --out out/students.csv --bom --delimiter semicolon
node src/cli.js report daily --format md
node src/cli.js report all --timeout 1   # демонстрація тайм-ауту: «перевищено тайм-аут»
npm run demo:loop
npm run gen:csv              # 200 000 рядків (під час генерації ~56 очікувань drain)
npm run bench:import         # 3 прогони кожного режиму
tail -n 3 logs/audit.jsonl   # журнал подій
```

## Результати вимірювань (Linux, Node 22)
200 тис. рядків, середнє з 3 прогонів:

| Режим | Час | Пам'ять (RSS) |
|---|---|---|
| stream (потоковий розбір) | ~385 мс | ~71 МБ |
| readFile + split | ~360 мс | ~111 МБ |
| stream-full (повний імпорт із валідацією) | ~990 мс | ~260 МБ |

2 млн рядків:

| Режим | Час | RSS |
|---|---|---|
| stream | 3311 мс | 70 МБ |
| readFile + split | 3792 мс | 343 МБ |
| stream-full | 10808 мс | 1798 МБ |

**Висновок:** на малому файлі readFile трохи швидший, але пам'ять росте пропорційно розміру файлу; потік тримає пам'ять сталою (~70 МБ і для 200 тис., і для 2 млн). stream-full великий, бо всі прийняті записи зберігаються у JSON-сховище (обмеження ЛР1, у ЛР4 це вирішує БД). Свої цифри на своєму ПК можуть відрізнятися — це нормально.

## Що пояснювати на захисті
1. `src/csv/parse.js` — скінченний автомат по символах (поле, у лапках, лапка в лапках), чому потрібен `StringDecoder`.
2. Backpressure: `gen-enrollments-csv.js` — `if (!out.write(line)) await once(out, "drain")`.
3. `pipeline` vs `.pipe()`: pipeline закриває всі потоки й передає помилку; підтримує `signal`.
4. `createLimit(2)` — черга промісів, одночасно виконується не більше 2.
5. Помилка, яку виправляли: `rejected.push(...arr)` для 200 тис. елементів переповнює стек — тому push у циклі.

## Відповіді на ключові питання
- **4 типи потоків:** Readable, Writable, Duplex, Transform; objectMode — чанк будь-який об'єкт.
- **highWaterMark** — поріг буфера, після якого `write()` повертає false.
- **Чому не `split("\n")` для CSV:** перенос рядка може бути всередині лапок.
- **EventEmitter:** синхронно викликає слухачів у порядку реєстрації; подія `error` без слухача кидає виняток.
- **process.nextTick vs Promise:** nextTick-черга обробляється раніше за мікрозадачі; `setImmediate` — фаза check, після I/O.
- **Promise.all vs allSettled:** all падає на першій помилці, allSettled дає результат кожного звіту.
- **AbortController/AbortSignal.timeout** — стандартний спосіб скасувати потік/операцію.
