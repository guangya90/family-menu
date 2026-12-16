import { createHmac } from "node:crypto";
import { one } from "./db";

export type Channel = "dingtalk" | "pushplus" | "serverchan" | "email";

export interface PushOutcome {
  channel: Channel;
  ok: boolean;
  detail: string;
}

export const CHANNEL_LABEL: Record<Channel, string> = {
  dingtalk: "钉钉群机器人",
  pushplus: "微信（PushPlus）",
  serverchan: "微信（Server酱）",
  email: "邮件",
};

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

/**
 * 配置优先级：数据库 settings 表 > 环境变量。
 *
 * 为什么数据库在前：设置页改完要立刻生效。反过来的话，一旦环境变量里
 * 写了值，用户在界面上改什么都不会起作用，还看不出原因。
 * 环境变量因此是「部署级默认值」——库里没有时兜底，比如数据库被重建。
 */
async function cfg(key: string, envKey: string): Promise<string> {
  try {
    const row = await one<{ value: string }>(
      "SELECT value FROM settings WHERE key = $1",
      [key],
    );
    const fromDb = row?.value?.trim();
    if (fromDb) return fromDb;
  } catch {
    // settings 表还没建出来（迁移未跑）时不该让推送直接炸，回落环境变量
  }
  return process.env[envKey]?.trim() ?? "";
}

// ── 钉钉群机器人 ────────────────────────────────────────────

export async function pushDingTalk(text: string): Promise<PushOutcome> {
  const webhook = await cfg("dingtalk_webhook", "DINGTALK_WEBHOOK");
  const secret = await cfg("dingtalk_secret", "DINGTALK_SECRET");

  if (!webhook) {
    return { channel: "dingtalk", ok: false, detail: "未配置 Webhook" };
  }

  let url = webhook;
  if (secret) {
    const ts = Date.now().toString();
    const sign = createHmac("sha256", secret).update(`${ts}\n${secret}`).digest("base64");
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
    return { channel: "dingtalk", ok, detail: ok ? "已发送" : `HTTP ${res.status} ${brief(body)}` };
  } catch (err) {
    return { channel: "dingtalk", ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

// ── 微信：PushPlus ─────────────────────────────────────────
// 个人微信没有官方推送接口，PushPlus 走公众号模板消息把内容送到微信，
// 免费额度对家庭用量完全够。注册后在「一对一推送」页拿 token。

export async function pushPushPlus(subject: string, text: string): Promise<PushOutcome> {
  const token = await cfg("pushplus_token", "PUSHPLUS_TOKEN");
  if (!token) return { channel: "pushplus", ok: false, detail: "未配置 token" };

  try {
    const res = await fetch("https://www.pushplus.plus/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        title: subject,
        content: text,
        template: "markdown",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => null)) as { code?: number; msg?: string } | null;
    const ok = res.ok && data?.code === 200;
    return {
      channel: "pushplus",
      ok,
      detail: ok ? "已发送" : `HTTP ${res.status} ${data?.msg ?? "返回异常"}`,
    };
  } catch (err) {
    return { channel: "pushplus", ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

// ── 微信：Server酱 ─────────────────────────────────────────
// 老牌方案，SendKey 形如 SCT…，用 form 提交更稳（它的 JSON 接口版本差异较大）。

export async function pushServerChan(subject: string, text: string): Promise<PushOutcome> {
  const key = await cfg("serverchan_key", "SERVERCHAN_KEY");
  if (!key) return { channel: "serverchan", ok: false, detail: "未配置 SendKey" };

  try {
    const res = await fetch(`https://sctapi.ftqq.com/${encodeURIComponent(key)}.send`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ title: subject.slice(0, 32), desp: text }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => null)) as { code?: number; message?: string } | null;
    const ok = res.ok && data?.code === 0;
    return {
      channel: "serverchan",
      ok,
      detail: ok ? "已发送" : `HTTP ${res.status} ${data?.message ?? "返回异常"}`,
    };
  } catch (err) {
    return { channel: "serverchan", ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

// ── 邮件兜底 ───────────────────────────────────────────────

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
    const info = await transport.sendMail({ from, to, subject, text });
    return { channel: "email", ok: true, detail: `已发送 ${info.messageId ?? ""}`.trim() };
  } catch (err) {
    return { channel: "email", ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

// ── 编排 ──────────────────────────────────────────────────

/** 某个通道是否配好了（用来决定发不发） */
async function configured(channel: Channel): Promise<boolean> {
  switch (channel) {
    case "dingtalk":
      return !!(await cfg("dingtalk_webhook", "DINGTALK_WEBHOOK"));
    case "pushplus":
      return !!(await cfg("pushplus_token", "PUSHPLUS_TOKEN"));
    case "serverchan":
      return !!(await cfg("serverchan_key", "SERVERCHAN_KEY"));
    case "email": {
      const [host, user, pass, to] = await Promise.all([
        cfg("smtp_host", "SMTP_HOST"),
        cfg("smtp_user", "SMTP_USER"),
        cfg("smtp_pass", "SMTP_PASS"),
        cfg("mail_to", "MAIL_TO"),
      ]);
      return !!(host && user && pass && to);
    }
  }
}

const PRIORITY: Channel[] = ["dingtalk", "pushplus", "serverchan", "email"];

/**
 * 发给所有**已配置**的通道，并发执行，只要有一个成功就算成功。
 *
 * 为什么不是"主通道失败才发下一个"：家里配多个通道的动机就是冗余，
 * 少一条就少一个提醒；而且并发比串行快，界面上也能一眼看到每条通道的结果。
 */
export async function pushAll(text: string, subject: string): Promise<PushOutcome[]> {
  const flags = await Promise.all(PRIORITY.map((c) => configured(c)));
  const active = PRIORITY.filter((_, i) => flags[i]);

  if (active.length === 0) {
    return [
      {
        channel: "dingtalk",
        ok: false,
        detail: "还没有配置任何推送通道，去「设置」里配一个",
      },
    ];
  }

  const plain = text.replace(/\*\*/g, "");
  return Promise.all(
    active.map((c) => {
      switch (c) {
        case "dingtalk":
          return pushDingTalk(text);
        case "pushplus":
          return pushPushPlus(subject, text);
        case "serverchan":
          return pushServerChan(subject, text);
        case "email":
          return pushEmail(subject, plain);
      }
    }),
  );
}
