import { NextResponse } from "next/server";
import { one, query } from "@/lib/db";
import { guard, bad } from "@/lib/api";

export const runtime = "nodejs";

const ALLOWED = new Set([
  "dingtalk_webhook",
  "dingtalk_secret",
  "smtp_host",
  "smtp_port",
  "smtp_user",
  "smtp_pass",
  "mail_to",
  "mail_from",
]);

/** 只回显是否已配置，不回传密钥原文 */
const SECRET_KEYS = new Set(["dingtalk_webhook", "dingtalk_secret", "smtp_pass"]);

export async function GET() {
  const g = await guard();
  if (!g.ok) return g.res;

  const { rows } = await query<{ key: string; value: string }>(
    "SELECT key, value FROM settings",
  );
  const map: Record<string, { configured: boolean; value: string }> = {};
  for (const k of ALLOWED) map[k] = { configured: false, value: "" };
  for (const r of rows) {
    if (!ALLOWED.has(r.key)) continue;
    const isSecret = SECRET_KEYS.has(r.key);
    map[r.key] = {
      configured: !!r.value,
      value: isSecret ? (r.value ? "••••••" : "") : r.value,
    };
  }

  // 环境变量优先级更高
  const envMap: Record<string, string> = {
    dingtalk_webhook: "DINGTALK_WEBHOOK",
    dingtalk_secret: "DINGTALK_SECRET",
    smtp_host: "SMTP_HOST",
    smtp_port: "SMTP_PORT",
    smtp_user: "SMTP_USER",
    smtp_pass: "SMTP_PASS",
    mail_to: "MAIL_TO",
    mail_from: "MAIL_FROM",
  };
  for (const [k, envKey] of Object.entries(envMap)) {
    if (process.env[envKey]?.trim()) {
      map[k] = {
        configured: true,
        value: SECRET_KEYS.has(k) ? "••••••（来自环境变量）" : process.env[envKey]!.trim(),
      };
    }
  }

  return NextResponse.json({ settings: map });
}

export async function PUT(req: Request) {
  const g = await guard();
  if (!g.ok) return g.res;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const entries = Object.entries(body).filter(([k]) => ALLOWED.has(k));
  if (entries.length === 0) return bad("没有可保存的配置项");

  for (const [key, raw] of entries) {
    const value = String(raw ?? "").trim();
    if (value === "••••••") continue; // 用户没改的掩码值跳过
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
  const channel = body.channel === "email" ? "email" : "dingtalk";
  const { pushDingTalk, pushEmail } = await import("@/lib/push");

  const text = `### ✅ 配置测试\n\n这是一条来自「今天吃什么」的测试消息。\n\n- 成员：${g.session.name}\n- 时间：${new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}`;
  const outcome =
    channel === "email"
      ? await pushEmail("配置测试", text.replace(/\*\*/g, ""))
      : await pushDingTalk(text);

  const logged = await one<{ id: number }>(
    `INSERT INTO push_logs (member_id, plan_date, channel, status, detail)
     VALUES ($1, CURRENT_DATE, $2, $3, $4) RETURNING id`,
    [g.session.memberId, outcome.channel, outcome.ok ? "ok" : "failed", outcome.detail.slice(0, 500)],
  );

  return NextResponse.json({ outcome, logId: logged?.id });
}
