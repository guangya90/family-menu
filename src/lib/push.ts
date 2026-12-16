import { createHmac } from "node:crypto";
import { one } from "./db";

export interface PushOutcome {
  channel: "dingtalk" | "email";
  ok: boolean;
  detail: string;
}

/** 上游返回的 HTML 错误页压成一句话，别把整页塞进界面 */
function brief(raw: string): string {
  const text = raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (text || raw).slice(0, 120);
}

/** 配置优先读环境变量，其次读数据库 settings 表（改完即时生效，不用重新部署） */
async function cfg(key: string, envKey: string): Promise<string> {
  const fromEnv = process.env[envKey];
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  const row = await one<{ value: string }>("SELECT value FROM settings WHERE key = $1", [key]);
  return row?.value?.trim() ?? "";
}

export async function pushDingTalk(text: string): Promise<PushOutcome> {
  const webhook = await cfg("dingtalk_webhook", "DINGTALK_WEBHOOK");
  const secret = await cfg("dingtalk_secret", "DINGTALK_SECRET");

  if (!webhook) {
    return { channel: "dingtalk", ok: false, detail: "未配置 DINGTALK_WEBHOOK（环境变量或设置页）" };
  }

  let url = webhook;
  if (secret) {
    const ts = Date.now().toString();
    const sign = createHmac("sha256", secret)
      .update(`${ts}\n${secret}`)
      .digest("base64");
    const sep = webhook.includes("?") ? "&" : "?";
    url = `${webhook}${sep}timestamp=${ts}&sign=${encodeURIComponent(sign)}`;
  }

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        msgtype: "markdown",
        markdown: { title: "今日点菜", text },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.text()).slice(0, 300);
    const ok = res.ok && body.includes('"errcode":0');
    return {
      channel: "dingtalk",
      ok,
      detail: ok ? "已发送" : `HTTP ${res.status} ${brief(body)}`,
    };
  } catch (err) {
    return {
      channel: "dingtalk",
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function pushEmail(subject: string, text: string): Promise<PushOutcome> {
  const host = await cfg("smtp_host", "SMTP_HOST");
  const port = await cfg("smtp_port", "SMTP_PORT");
  const user = await cfg("smtp_user", "SMTP_USER");
  const pass = await cfg("smtp_pass", "SMTP_PASS");
  const to = await cfg("mail_to", "MAIL_TO");
  const from = (await cfg("mail_from", "MAIL_FROM")) || user;

  if (!host || !user || !pass || !to) {
    return { channel: "email", ok: false, detail: "SMTP 配置不完整（需要 host/port/user/pass/to）" };
  }

  try {
    const nodemailer = await import("nodemailer");
    const transport = nodemailer.createTransport({
      host,
      port: Number(port || 465),
      secure: Number(port || 465) === 465,
      auth: { user, pass },
    });
    const info = await transport.sendMail({
      from,
      to,
      subject,
      text,
    });
    return { channel: "email", ok: true, detail: `已发送 ${info.messageId ?? ""}`.trim() };
  } catch (err) {
    return {
      channel: "email",
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * 主通道钉钉 + 兜底邮件。
 * 只要有一个通道成功就算成功，detail 里写清楚每个通道的结果。
 */
export async function pushAll(text: string, subject: string): Promise<PushOutcome[]> {
  const outcomes: PushOutcome[] = [];
  const ding = await pushDingTalk(text);
  outcomes.push(ding);
  if (!ding.ok) {
    outcomes.push(await pushEmail(subject, text.replace(/\*\*/g, "")));
  }
  return outcomes;
}
