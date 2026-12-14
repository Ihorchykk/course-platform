// Обробники команд CLI: розбір опцій, виклик сервісу, вивід результату
import { createInterface } from "node:readline/promises";
import * as service from "../services/entityService.js";
import { coerce, ENTITIES } from "../models/schemas.js";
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

function positiveInt(raw, fallback, option) {
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new UsageError(`--${option}: очікується додатне ціле число`);
  }
  return value;
}

function need(entity, id, withId = false) {
  if (!entity) throw new UsageError(`Вкажіть сутність: ${ENTITIES.join(", ")}`);
  if (withId && id === undefined) throw new UsageError("Вкажіть id запису");
}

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

const output = (data, asJson, render) =>
  console.log(asJson ? JSON.stringify(data, null, 2) : render(data));

export const commands = {
  // #region list
  async list({ entity, values }) {
    need(entity);
    const result = await service.list(entity, {
      filter: parsePairs(values.where, "where"),
      sort: values.sort,
      order: values.desc ? "desc" : "asc",
      page: positiveInt(values.page, 1, "page"),
      pageSize: positiveInt(values.limit, config.pageSize, "limit"),
    });
    output(result, values.json, ({ items, total, page, pageSize }) => {
      const pages = Math.max(1, Math.ceil(total / pageSize));
      return `${formatTable(items)}\n\nЗаписів: ${total} · сторінка ${page} з ${pages}`;
    });
  },
  // #endregion

  async add({ entity, values }) {
    need(entity);
    const data = coerce(entity, parsePairs(values.set, "set"));
    const record = await service.create(entity, data);
    output(record, values.json, (x) => `Створено id=${x.id}\n${formatTable([x])}`);
  },

  async get({ entity, id, values }) {
    need(entity, id, true);
    output(await service.getById(entity, id), values.json, (x) => formatTable([x]));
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
    if (!values.yes && !(await confirm(`Видалити ${entity} id=${id}?`))) {
      console.log("Скасовано");
      return;
    }
    await service.remove(entity, id);
    console.log(`Видалено ${entity} id=${id}`);
  },

  async stats({ values }) {
    output(await service.stats(), values.json, formatStats);
  },
};
