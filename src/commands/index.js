// Обробники команд CLI: розбір опцій, виклик сервісу, вивід результату
import { createInterface } from "node:readline/promises";
import * as service from "../services/entityService.js";
import { parseCondition } from "../services/query.js";
import { coerce, ENTITIES, schemas } from "../models/schemas.js";
import { formatTable, formatStats } from "../utils/format.js";
import { UsageError } from "../utils/errors.js";
import { config } from "../config.js";

// ["field=value", ...] -> { field: "value", ... }
export function parsePairs(pairs = [], option) {
  const result = {};
  for (const pair of pairs) {
    const eq = pair.indexOf("=");
    if (eq <= 0) {
      throw new UsageError(`--${option}: очікується поле=значення, отримано "${pair}"`);
    }
    result[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
  }
  return result;
}

export function positiveInt(raw, fallback, option) {
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new UsageError(`--${option}: очікується додатне ціле число`);
  }
  return value;
}

export function need(entity, id, withId = false) {
  if (!entity) throw new UsageError(`Вкажіть сутність: ${ENTITIES.join(", ")}`);
  if (!ENTITIES.includes(entity)) {
    throw new UsageError(`Невідома сутність "${entity}". Доступні: ${ENTITIES.join(", ")}`);
  }
  if (withId && id === undefined) throw new UsageError("Вкажіть id запису");
}

// --fields code,title,credits -> перелік колонок таблиці (ЛР1, завдання 3)
function parseFields(entity, raw) {
  if (!raw) return undefined;
  const fields = raw.split(",").map((f) => f.trim()).filter(Boolean);
  const known = ["id", ...Object.keys(schemas[entity])];
  const unknown = fields.filter((f) => !known.includes(f));
  if (unknown.length > 0) {
    throw new UsageError(`--fields: невідомі поля ${unknown.join(", ")}. Доступні: ${known.join(", ")}`);
  }
  return fields;
}

const pick = (record, fields) =>
  (fields ? Object.fromEntries(fields.map((f) => [f, record[f]])) : record);

async function confirm(question) {
  if (!process.stdin.isTTY) return false; // у скриптах використовуйте --yes
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`${question} [y/N] `);
    return /^(y|yes|т|так)$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}

export const output = (data, asJson, render) =>
  console.log(asJson ? JSON.stringify(data, null, 2) : render(data));

export const commands = {
  // #region list
  async list({ entity, values }) {
    need(entity);
    const fields = parseFields(entity, values.fields);
    const result = await service.list(entity, {
      conditions: (values.where ?? []).map((w) => parseCondition(entity, w)),
      teacher: values.teacher,
      sort: values.sort,
      order: values.desc ? "desc" : "asc",
      page: positiveInt(values.page, 1, "page"),
      pageSize: positiveInt(values.limit, config.pageSize, "limit"),
    });
    const shown = { ...result, items: result.items.map((x) => pick(x, fields)) };
    output(shown, values.json, ({ items, total, page, pageSize }) => {
      const pages = Math.max(1, Math.ceil(total / pageSize));
      return `${formatTable(items, fields)}\n\nЗаписів: ${total} · сторінка ${page} з ${pages}`;
    });
  },
  // #endregion

  async get({ entity, id, values }) {
    need(entity, id, true);
    const fields = parseFields(entity, values.fields);
    const record = pick(await service.getById(entity, id), fields);
    output(record, values.json, (x) => formatTable([x], fields));
  },

  async add({ entity, values }) {
    need(entity);
    const data = coerce(entity, parsePairs(values.set, "set"));
    const record = await service.create(entity, data);
    output(record, values.json, (x) => `Створено id=${x.id}\n${formatTable([x])}`);
  },

  async update({ entity, id, values }) {
    need(entity, id, true);
    const patch = coerce(entity, parsePairs(values.set, "set"));
    if (Object.keys(patch).length === 0) {
      throw new UsageError("Вкажіть хоча б одне --set поле=значення");
    }
    const record = await service.update(entity, id, patch);
    output(record, values.json, (x) => `Оновлено id=${x.id}\n${formatTable([x])}`);
  },

  async remove({ entity, id, values }) {
    need(entity, id, true);
    await service.getById(entity, id); // «не знайдено» – ще до запитання
    const what = values.cascade ? " разом із пов'язаними записами" : "";
    if (!values.yes && !(await confirm(`Видалити ${entity} id=${id}${what}?`))) {
      console.log("Скасовано");
      return;
    }
    const { report } = await service.remove(entity, id, { cascade: values.cascade });
    output(report, values.json, (r) => [
      `Видалено ${entity} id=${id}`,
      ...Object.entries(r).map(([name, count]) => `  ${name.padEnd(12)} ${count}`),
    ].join("\n"));
  },

  async stats({ values }) {
    output(await service.stats(), values.json, formatStats);
  },
};
