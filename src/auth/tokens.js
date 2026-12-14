// Токени: JWT доступу (HS256, 15 хв) і непрозорий токен оновлення (зберігається як SHA-256)
import { randomBytes, createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import { config } from "../config.js";

const ISSUER = "course-platform";
const AUDIENCE = "course-platform-api";

function secret() {
  if (config.jwtSecret.length < 32) {
    throw new Error("JWT_SECRET не задано або коротший за 32 символи (див. .env.example)");
  }
  return config.jwtSecret;
}

export function signAccessToken(user) {
  const claims = {
    role: user.role,
    tid: user.teacherId ?? null,
    sid: user.studentId ?? null,
  };
  return jwt.sign(claims, secret(), {
    algorithm: "HS256",
    subject: String(user.id),
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: config.accessTokenTtl,
  });
}

export function verifyAccessToken(token) {
  // Явний перелік алгоритмів захищає від підміни алгоритму в заголовку токена (alg: none)
  const payload = jwt.verify(token, secret(), {
    algorithms: ["HS256"],
    issuer: ISSUER,
    audience: AUDIENCE,
  });
  return {
    id: Number(payload.sub),
    role: payload.role,
    teacherId: payload.tid,
    studentId: payload.sid,
  };
}

// Непрозорий токен оновлення: 256 біт випадковості; у базі – лише його хеш
export const newRefreshToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token) => createHash("sha256").update(String(token)).digest("hex");

export function assertSecretConfigured() {
  secret();
}
