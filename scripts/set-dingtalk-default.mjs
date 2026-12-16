/**
 * 把钉钉默认通道写进 settings 表。
 *
 * 为什么写库而不是只写环境变量：
 *   - push.ts 的优先级是 数据库 > 环境变量，写库立刻生效，不用重新部署；
 *   - 线上和本地 dev 共用同一个 Neon 库，写一次两边都认；
 *   - 仓库是 public 的，密钥只能进库/环境变量，绝不能进源码。
 *
 * 用法：
 *   node scripts/set-dingtalk-default.mjs --webhook <url> --secret <sec>
 *   node scripts/set-dingtalk-default.mjs --show     # 只看当前配置
 */
import { readFileSync } from "node:fs";
import pg from "pg";

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      const key = l.slice(0, i).trim();
      let val = l.slice(i + 1).trim();
      if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
      return [key, val];
    }),
);

const client = new pg.Client({
  connectionString: env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
await client.connect();

/** 只露头尾，确认「写对了」又不把密钥打到日志里 */
function mask(v) {
  if (!v) return "(空)";
  if (v.length <= 16) return `${v.slice(0, 4)}…(${v.length})`;
  return `${v.slice(0, 8)}…${v.slice(-6)} (${v.length} 字符)`;
}

async function show() {
  const r = await client.query(
    `SELECT key, value FROM settings WHERE key IN ('dingtalk_webhook', 'dingtalk_secret') ORDER BY key`,
  );
  if (r.rows.length === 0) {
    console.log("settings 里没有钉钉配置（走环境变量兜底）");
    return;
  }
  for (const row of r.rows) console.log(`  ${row.key} = ${mask(row.value)}`);
}

if (process.argv.includes("--show")) {
  console.log("当前 settings 里的钉钉配置:");
  await show();
  await client.end();
  process.exit(0);
}

const webhook = arg("webhook");
const secret = arg("secret");

if (!webhook) {
  console.error("缺少 --webhook");
  process.exit(1);
}

// 先校验一遍格式，写错了比没写更麻烦
if (!/^https:\/\/oapi\.dingtalk\.com\/robot\/send\?access_token=[0-9a-f]{64}$/.test(webhook)) {
  console.error("webhook 格式不像钉钉机器人地址：应为 https://oapi.dingtalk.com/robot/send?access_token=<64位十六进制>");
  console.error("实际收到:", webhook.slice(0, 80));
  process.exit(1);
}
if (secret && !/^SEC[0-9a-f]{64}$/.test(secret)) {
  console.error("secret 格式不像加签密钥：应为 SEC + 64 位十六进制");
  console.error("实际收到:", secret.slice(0, 20), `(${secret.length} 字符)`);
  process.exit(1);
}

const upsert = async (key, value) => {
  await client.query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, value],
  );
};

await upsert("dingtalk_webhook", webhook);
console.log("已写入 dingtalk_webhook =", mask(webhook));

if (secret) {
  await upsert("dingtalk_secret", secret);
  console.log("已写入 dingtalk_secret  =", mask(secret));
} else {
  console.log("没给 secret，保留原值（如果机器人用的是自定义关键词，本来就该空）");
}

console.log("\n写入后:");
await show();

await client.end();
