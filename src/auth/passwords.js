// Хешування паролів (bcrypt) і вимоги до пароля (варіант 3: ≥ 12 символів, літера й цифра)
import bcrypt from "bcryptjs";
import { config } from "../config.js";

export const PASSWORD_RULES = "щонайменше 12 символів, принаймні одна літера й одна цифра";

// Повертає масив порушень; порожній масив – пароль прийнятний
export function checkPasswordPolicy(password) {
  const errors = [];
  if (typeof password !== "string") return ["password: очікується рядок"];
  if ([...password].length < 12) errors.push("password: щонайменше 12 символів");
  if (!/\p{L}/u.test(password)) errors.push("password: має містити літеру");
  if (!/\d/.test(password)) errors.push("password: має містити цифру");
  // bcrypt враховує лише перші 72 байти: довші паролі відхиляємо явно
  if (Buffer.byteLength(password, "utf8") > 72) errors.push("password: не більше 72 байтів у UTF-8");
  return errors;
}

export function hashPassword(password) {
  return bcrypt.hash(password, config.bcryptRounds);
}

export function verifyPassword(password, hash) {
  return bcrypt.compare(String(password ?? ""), hash);
}

// Фіктивний хеш для неіснуючих email: час відповіді не розкриває наявність облікового запису
let dummyHash;
export async function verifyAgainstDummy(password) {
  dummyHash ??= await bcrypt.hash("dummy-password-0000", config.bcryptRounds);
  await bcrypt.compare(String(password ?? ""), dummyHash);
  return false;
}
