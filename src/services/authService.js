// Автентифікація: вхід, ротація токенів оновлення, вихід, керування користувачами
import { db } from "../db/knex.js";
import {
  hashPassword, verifyPassword, verifyAgainstDummy, checkPasswordPolicy,
} from "../auth/passwords.js";
import { signAccessToken, newRefreshToken, hashToken } from "../auth/tokens.js";
import { config } from "../config.js";
import { logger } from "../utils/logger.js";
import {
  UnauthorizedError, ValidationError, NotFoundError,
} from "../utils/errors.js";
import { mapDbError } from "../db/dbErrors.js";

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const INVALID_CREDENTIALS = "Невірний email або пароль";

const nowIso = () => new Date().toISOString();
const addMinutes = (m) => new Date(Date.now() + m * 60_000).toISOString();
const addDays = (d) => new Date(Date.now() + d * 86_400_000).toISOString();

export const publicUser = (u) => ({
  id: u.id, email: u.email, role: u.role, teacherId: u.teacherId, studentId: u.studentId,
});

async function issueTokens(trx, user) {
  const refreshToken = newRefreshToken();
  const [id] = await trx("refresh_tokens").insert({
    userId: user.id,
    tokenHash: hashToken(refreshToken),
    expiresAt: addDays(config.refreshTokenDays),
    createdAt: nowIso(),
  });
  return {
    tokenId: id,
    tokens: {
      accessToken: signAccessToken(user),
      refreshToken,
      tokenType: "Bearer",
      expiresIn: config.accessTokenTtl,
    },
  };
}

// #region login
export async function login(email, password) {
  const user = await db("users").whereRaw("email = ? COLLATE NOCASE", [String(email ?? "")]).first();
  if (!user) {
    await verifyAgainstDummy(password);
    logger.warn("Невдала спроба входу: невідомий email");
    throw new UnauthorizedError(INVALID_CREDENTIALS);
  }
  if (user.lockedUntil && user.lockedUntil > nowIso()) {
    // відповідь збігається з відповіддю на невірний пароль
    await verifyAgainstDummy(password);
    logger.warn("Спроба входу в заблокований обліковий запис", { userId: user.id });
    throw new UnauthorizedError(INVALID_CREDENTIALS);
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    const failedLogins = user.failedLogins + 1;
    const locked = failedLogins >= MAX_FAILED_LOGINS;
    await db("users").where({ id: user.id }).update({
      failedLogins: locked ? 0 : failedLogins,
      lockedUntil: locked ? addMinutes(LOCK_MINUTES) : null,
    });
    logger.warn("Невдала спроба входу", { userId: user.id, failedLogins, locked });
    throw new UnauthorizedError(INVALID_CREDENTIALS);
  }
  return db.transaction(async (trx) => {
    await trx("users").where({ id: user.id })
      .update({ failedLogins: 0, lockedUntil: null });
    const { tokens } = await issueTokens(trx, user);
    return { user: publicUser(user), ...tokens };
  });
}
// #endregion

// #region refresh
// Ротація: кожне використання замінює токен новим. Повторне пред'явлення вже
// використаного токена – ознака викрадення: відкликаються всі токени користувача.
// Виняток усередині транзакції скасував би й відкликання, тому транзакція повертає
// ознаку помилки, а виняток генерується після її фіксації
export async function refresh(refreshToken) {
  const result = await db.transaction(async (trx) => {
    const stored = await trx("refresh_tokens").where({ tokenHash: hashToken(refreshToken) }).first();
    if (!stored) return { error: "unknown" };
    if (stored.revokedAt) {
      const revoked = await trx("refresh_tokens")
        .where({ userId: stored.userId }).whereNull("revokedAt").update({ revokedAt: nowIso() });
      return { error: "reuse", userId: stored.userId, revoked };
    }
    if (stored.expiresAt <= nowIso()) return { error: "expired" };
    const user = await trx("users").where({ id: stored.userId }).first();
    const { tokenId, tokens } = await issueTokens(trx, user);
    await trx("refresh_tokens").where({ id: stored.id })
      .update({ revokedAt: nowIso(), replacedBy: tokenId });
    return { user: publicUser(user), ...tokens };
  });
  if (result.error === "reuse") {
    logger.warn("Повторне використання токена оновлення: відкликано всі токени користувача",
      { userId: result.userId, revoked: result.revoked });
  }
  if (result.error) throw new UnauthorizedError("Токен оновлення недійсний");
  return result;
}
// #endregion

export async function logout(refreshToken) {
  await db("refresh_tokens").where({ tokenHash: hashToken(refreshToken) })
    .whereNull("revokedAt").update({ revokedAt: nowIso() });
}

export async function me(userId) {
  const user = await db("users").where({ id: userId }).first();
  if (!user) throw new UnauthorizedError("Користувача не існує");
  return publicUser(user);
}

// #region users
// Створення користувача адміністратором; вимоги до пароля – варіант 3
export async function createUser({ email, password, role, teacherId = null, studentId = null }) {
  const errors = checkPasswordPolicy(password);
  if (String(password).toLowerCase() === String(email).toLowerCase()) {
    errors.push("password: не може збігатися з email");
  }
  if (role === "teacher" && !teacherId) errors.push("teacherId: обов'язковий для ролі teacher");
  if (role === "student" && !studentId) errors.push("studentId: обов'язковий для ролі student");
  if (errors.length > 0) throw new ValidationError(errors);
  try {
    const [id] = await db("users").insert({
      email,
      passwordHash: await hashPassword(password),
      role,
      teacherId: role === "teacher" ? teacherId : null,
      studentId: role === "student" ? studentId : null,
      createdAt: nowIso(),
    });
    logger.change(`users: створено користувача id=${id}`, { role });
    return publicUser(await db("users").where({ id }).first());
  } catch (err) {
    const mapped = mapDbError(err);
    if (mapped.code === "CONFLICT") throw new ValidationError(["teacherId/studentId: запису не існує"]);
    throw mapped;
  }
}

export async function listUsers() {
  return (await db("users").orderBy("id")).map(publicUser);
}

export async function deleteUser(id) {
  const count = await db("users").where({ id }).del();
  if (count === 0) throw new NotFoundError("users", id);
}
// #endregion
