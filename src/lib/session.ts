import { createHmac, timingSafeEqual, randomBytes, scryptSync } from "node:crypto";
import { cookies } from "next/headers";
import { isDeployed } from "./env";

const COOKIE = "fm_session";
const MAX_AGE = 60 * 60 * 24 * 180; // 半年，家里自己用不需要频繁登录

function secret() {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;

  // 没有 SESSION_SECRET 时不能再用固定字符串兜底：那是公开在仓库里的值，
  // 任何人都能照着签一个 memberId 的 cookie 冒充家人登录。
  // 本地开发沿用固定值（方便热重载不失效），线上直接报错，逼部署方去配。
  if (isDeployed()) {
    throw new Error(
      "线上缺少 SESSION_SECRET：请在部署平台的环境变量里配置一个随机串，" +
        '可用 node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64url\'))" 生成',
    );
  }
  return "family-menu-dev-secret";
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export interface Session {
  memberId: number;
  name: string;
}

export function encodeSession(s: Session): string {
  const payload = Buffer.from(JSON.stringify(s)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function decodeSession(token: string | undefined): Session | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString()) as Session;
    if (typeof parsed.memberId !== "number" || typeof parsed.name !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  return decodeSession(store.get(COOKIE)?.value);
}

export async function setSession(s: Session) {
  const store = await cookies();
  store.set(COOKIE, encodeSession(s), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
    secure: process.env.NODE_ENV === "production",
  });
}

export async function clearSession() {
  const store = await cookies();
  store.delete(COOKIE);
}

/** PIN 只存哈希，不存明文 */
export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(pin, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPin(pin: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(pin, salt, 32).toString("hex");
  const a = Buffer.from(candidate);
  const b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b);
}
