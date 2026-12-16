import { NextResponse } from "next/server";
import { one, query } from "@/lib/db";
import { guard, bad } from "@/lib/api";
import { CHANNEL_LABEL, type Channel } from "@/lib/push";
import { todayISO } from "@/lib/date";

export const runtime = "nodejs";

const ALLOWED = new Set([
  "dingtalk_webhook",
  "dingtalk_secret",
  "pushplus_token",
  "serverchan_key",
  "smtp_host",
  "smtp_port",
  "smtp_user",
  "smtp_pass",
  "mail_to",
  "mail_from",
]);

/** 只回显是否已配置，不回传密钥原文 */
const SECRET_KEYS = new Set([
  "dingtalk_webhook",
  "dingtalk_secret",
  "pushplus_token",
  "serverchan_key",
  "smtp_pass",
]);

const ENV_MAP: Record<string, string> = {
  dingtalk_webhook: "DINGTALK_WEBHOOK",
  dingtalk_secret: "DINGTALK_SECRET",
  pushplus_token: "PUSHPLUS_TOKEN",
  serverchan_key: "SERVERCHAN_KEY",
  smtp_host: "SMTP_HOST",
  smtp_port: "SMTP_PORT",
  smtp_user: "SMTP_USER",
  smtp_pass: "SMTP_PASS",
  mail_to: "MAIL_TO",
  mail_from: "MAIL_FROM",
};

/** 每个通道由哪几个配置项决定"已配置" */
const CHANNEL_FIELDS: Record<Channel, string[]> = {
  dingtalk: ["dingtalk_webhook"],
  pushplus: ["pushplus_token"],
  serverchan: ["serverchan_key"],
  email: ["smtp_host", "smtp_user", "smtp_pass", "mail_to"],
};

export async function GET() {
  const g = await guard();
  if (!g.ok) return g.res;

  const { rows } = await query<{ key: string; value: string }>("SELECT key, value FROM settings");
  const dbValues = new Map<string, string>();
  for (const r of rows) {
    if (ALLOWED.has(r.key) && r.value) dbValues.set(r.key, r.value);
  }

  /**
   * 数据库优先、环境变量兜底——和 push.ts 的 cfg() 保持同一套优先级，
   * 否则界面显示"来自环境变量"、实际推送却用库里的值，排查时会打架。
   */
  const map: Record<
    string,
    { configured: boolean; value: string; source: "db" | "env" | "none"; hint?: string }
  > = {};
  for (const k of ALLOWED) map[k] = { configured: false, value: "", source: "none" };

  for (const k of ALLOWED) {
    const isSecret = SECRET_KEYS.has(k);
    const fromDb = dbValues.get(k);
    if (fromDb) {
      map[k] = {
        configured: true,
        value: isSecret ? "••••••" : fromDb,
        source: "db",
      };
      continue;
    }
    const envKey = ENV_MAP[k];
    const fromEnv = envKey ? process.env[envKey]?.trim() : "";
    if (fromEnv) {
      map[k] = {
        configured: true,
        // 默认值同样不回传原文，避免把部署密钥读出来
        value: isSecret ? "••••••" : fromEnv,
        source: "env",
        hint: "默认配置，可直接使用",
      };
    }
  }

  const channels = (Object.keys(CHANNEL_FIELDS) as Channel[]).map((c) => ({
    channel: c,
    label: CHANNEL_LABEL[c],
    ready: CHANNEL_FIELDS[c].every((k) => map[k]?.configured),
  }));

  return NextResponse.json({ settings: map, channels });
}

export async function PUT(req: Request) {
  const g = await guard();
  if (!g.ok) return g.res;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const entries = Object.entries(body).filter(([k]) => ALLOWED.has(k));
  if (entries.length === 0) return bad("没有可保存的配置项");

  for (const [key, raw] of entries) {
    const value = String(raw ?? "").trim();
    // 掩码值代表"用户没改这一项"，跳过，否则会把真密钥覆盖成六个点
    if (value === "••••••" || value.startsWith("••••••")) continue;
    await query(
      `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [key, value],
    );
  }
  return NextResponse.json({ ok: true });
}

/** 发一条测试消息，验证配置对不对 */
export async function POST(req: Request) {
  const g = await guard();
  if (!g.ok) return g.res;

  const body = (await req.json().catch(() => ({}))) as { channel?: string };
  const channel = (
    ["dingtalk", "pushplus", "serverchan", "email"].includes(body.channel ?? "")
      ? body.channel
      : "dingtalk"
  ) as Channel;

  const { pushDingTalk, pushPushPlus, pushServerChan, pushEmail } = await import("@/lib/push");

  const text = `### ✅ 配置测试\n\n这是一条来自「今天吃什么」的测试消息。\n\n- 成员：${g.session.name}\n- 时间：${new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}`;
  const subject = "配置测试";

  const outcome = await (channel === "email"
    ? pushEmail(subject, text.replace(/\*\*/g, ""))
    : channel === "pushplus"
      ? pushPushPlus(subject, text)
      : channel === "serverchan"
        ? pushServerChan(subject, text)
        : pushDingTalk(text));

  const logged = await one<{ id: number }>(
    `INSERT INTO push_logs (member_id, plan_date, channel, status, detail)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [
      g.session.memberId,
      todayISO(),
      outcome.channel,
      outcome.ok ? "ok" : "failed",
      outcome.detail.slice(0, 500),
    ],
  );

  return NextResponse.json({ outcome, logId: logged?.id });
}
