// Журнал аудиту JSON Lines (ЛР2, завдання 3): кожна зміна – окремий рядок
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFile, rm } from "node:fs/promises";

const dir = vi.hoisted(() => {
  const d = `${process.env.TMPDIR ?? "/tmp"}/cp-audit-${process.pid}`;
  process.env.LOG_DIR = d;
  process.env.LOG_TO_FILE = "true";
  return d;
});

const { setupDb, db } = await import("../helpers.js");
const service = await import("../../src/services/entityService.js");
const { flushAudit } = await import("../../src/events/auditLog.js");
const { logger } = await import("../../src/utils/logger.js");

beforeAll(setupDb);
afterAll(async () => {
  await db.destroy();
  await rm(dir, { recursive: true, force: true });
});

describe("журнал аудиту", () => {
  it("записує created, updated і removed з попереднім і новим значенням", async () => {
    const t = await service.create("teachers", {
      fullName: "Аудит Тест", email: "audit@univ.edu.ua", department: "Кафедра ПІ",
    });
    await service.update("teachers", t.id, { position: "асистент" });
    await service.remove("teachers", t.id);
    await flushAudit();
    await logger.flush();
    const lines = (await readFile(`${dir}/audit.log`, "utf8")).trim().split("\n").map((l) => JSON.parse(l));
    expect(lines.map((l) => l.event)).toEqual(["entity:created", "entity:updated", "entity:removed"]);
    expect(lines[1].before.position).toBeNull();
    expect(lines[1].after.position).toBe("асистент");
    const app = await readFile(`${dir}/app.log`, "utf8");
    expect(app).toMatch(/teachers: видалено запис/);
  });
});
