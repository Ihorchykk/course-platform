# course-platform · ЛР1

Консольна утиліта «Платформа обліку навчальних курсів» – еталонний код до лабораторної роботи №1.
Потрібен Node.js 22 LTS або новіший. Зовнішніх залежностей немає.

```bash
npm run help                                   # довідка
npm start -- list courses --sort credits --desc
npm start -- list students --where group=КН-31 --limit 3
npm start -- get courses 1 --json
npm start -- add teachers --set "fullName=Лисенко Роман Ігорович" --set email=r.lysenko@univ.edu.ua --set "department=Кафедра кібербезпеки"
npm start -- update courses 1 --set maxStudents=35
npm start -- remove enrollments 24 --yes
npm run stats
npm run seed                                   # 50 студентів, seed 42 (перезаписує data/)
```

У Windows для коректного виводу кирилиці в консолі виконайте `chcp 65001`.

## Структура

```
src/cli.js                    точка входу, розбір аргументів, коди виходу
src/commands/index.js         обробники команд
src/services/entityService.js бізнес-логіка і правила цілісності
src/storage/jsonStore.js      читання і атомарний запис JSON
src/models/schemas.js         схеми сутностей і валідація
src/utils/                    форматування, помилки, журнал
src/config.js                 налаштування з .env
scripts/seed.js               детермінований генератор даних
data/*.json                   дані: teachers, courses, students, enrollments
```

## Коди виходу

| Код | Значення |
|---|---|
| 0 | успіх |
| 1 | неочікувана помилка |
| 2 | неправильні аргументи |
| 3 | помилка валідації |
| 4 | запис не знайдено |
| 5 | конфлікт (є залежні записи) |
