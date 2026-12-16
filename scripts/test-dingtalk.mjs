/**
 * 用给定的 webhook + 加签密钥，真实发一条钉钉消息，验证配置对不对。
 *
 * 用法：
 *   node scripts/test-dingtalk.mjs
 *   node scripts/test-dingtalk.mjs --webhook <url> --secret <sec>
 *
 * 默认读环境变量 DINGTALK_WEBHOOK / DINGTALK_SECRET；
 * 都不给就报错，绝不内置密钥（仓库是公开的）。
 */
import { createHmac } from "node:crypto";

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const webhook = arg("webhook") ?? process.env.DINGTALK_WEBHOOK?.trim();
const secret = arg("secret") ?? process.env.DINGTALK_SECRET?.trim();

if (!webhook) {
  console.error("缺少 webhook：用 --webhook 传，或设 DINGTALK_WEBHOOK");
  process.exit(1);
}

// 和 src/lib/push.ts 保持完全一致的加签逻辑：
// 待签字符串是 `${timestamp}\n${secret}`，key 是 secret
let url = webhook;
if (secret) {
  const ts = Date.now().toString();
  const sign = createHmac("sha256", secret).update(`${ts}\n${secret}`).digest("base64");
  const sep = webhook.includes("?") ? "&" : "?";
  url = `${webhook}${sep}timestamp=${ts}&sign=${encodeURIComponent(sign)}`;
}

const text = [
  "### 🍚 钉钉默认通道验证",
  "",
  "这是一条来自「今天吃什么」的测试消息。",
  "",
  "- 用途：确认加签正确、群里能收到",
  `- 时间：${new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}`,
].join("\n");

const res = await fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    msgtype: "markdown",
    markdown: { title: "钉钉默认通道验证", text },
  }),
  signal: AbortSignal.timeout(15_000),
});

const body = await res.text();
console.log("HTTP", res.status);
console.log("返回:", body.slice(0, 400));

let parsed;
try {
  parsed = JSON.parse(body);
} catch {
  parsed = null;
}

if (res.ok && parsed?.errcode === 0) {
  console.log("\n✅ 发送成功，去群里看看。");
} else {
  console.log("\n❌ 发送失败。");
  if (parsed?.errcode === 310000) {
    console.log("   errcode 310000 = 加签校验失败：secret 不对，或手机时间偏差过大。");
  }
  if (parsed?.errcode === 300001) {
    console.log("   errcode 300001 = token 无效或机器人已被移除。");
  }
  process.exitCode = 1;
}
