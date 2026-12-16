/**
 * 清理线上测试数据，把菜品库还原成预置清单。
 *
 * 做法是拿 migrate.ts 里的 SEED 名单和库里实际数据对账，按差集修复：
 *  - 测试期改过名的 → 改回去
 *  - 测试期删掉的 → 补回来
 *  - 测试期新加的 → 删掉
 *  - 名字以「测试」开头的成员 → 删掉（meal_plans 级联）
 *
 * 用法：
 *   node scripts/cleanup-test-data.mjs           # 只预览
 *   node scripts/cleanup-test-data.mjs --apply   # 真的改
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const { Client } = pg;
const APPLY = process.argv.includes("--apply");

/** 测试期动过的菜：现在的名字 → 应该还原成的预置名字（null 表示删掉） */
const RENAMES = new Map([
  ["鲜肉包子", "包子"], // 测试改名留下的
]);
/** 测试期新加的、预置清单里没有的菜 */
const EXTRA = new Set(["红豆双皮奶"]);
/** 测试期被删掉、需要补回的预置菜 */
const RESTORE = [["手抓饼", "breakfast", "dish"]];

function loadEnv() {
  const raw = readFileSync(".env.local", "utf8");
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

const env = loadEnv();
const url = env.DATABASE_URL || env.POSTGRES_URL;
if (!url) {
  console.error("没有找到 DATABASE_URL / POSTGRES_URL");
  process.exit(1);
}

const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();

const members = await c.query(
  `SELECT id, name FROM members WHERE name LIKE '测试%' OR name = '清理临时' ORDER BY id`,
);
const renames = await c.query(
  `SELECT id, name FROM dishes WHERE name = ANY($1::text[]) ORDER BY id`,
  [[...RENAMES.keys()]],
);
const extras = await c.query(
  `SELECT id, name FROM dishes WHERE name = ANY($1::text[]) ORDER BY id`,
  [[...EXTRA]],
);
const restores = await c.query(
  `SELECT name FROM dishes WHERE name = ANY($1::text[])`,
  [RESTORE.map((r) => r[0])],
);
const restoreMissing = RESTORE.filter(
  (r) => !restores.rows.some((x) => x.name === r[0]),
);

console.log(`\n【成员】删除 ${members.rows.length} 个`);
for (const r of members.rows) console.log(`  ${r.id}  ${r.name}`);

console.log(`\n【改名还原】${renames.rows.length} 条`);
for (const r of renames.rows) console.log(`  ${r.id}  ${r.name} → ${RENAMES.get(r.name)}`);

console.log(`\n【删除多余菜】${extras.rows.length} 条`);
for (const r of extras.rows) console.log(`  ${r.id}  ${r.name}`);

console.log(`\n【补回预置菜】${restoreMissing.length} 条`);
for (const r of restoreMissing) console.log(`  + ${r[0]} (${r[1]}/${r[2]})`);

if (!APPLY) {
  console.log("\n预览模式，没有改动。加 --apply 才执行。");
  await c.end();
  process.exit(0);
}

await c.query("BEGIN");
try {
  const dm = await c.query(
    `DELETE FROM members WHERE name LIKE '测试%' OR name = '清理临时' RETURNING id`,
  );
  let renamed = 0;
  for (const [from, to] of RENAMES) {
    // 目标名若已存在则跳过，避免撞唯一约束
    const exists = await c.query("SELECT 1 FROM dishes WHERE name = $1", [to]);
    if (exists.rowCount) continue;
    const r = await c.query("UPDATE dishes SET name = $2 WHERE name = $1 RETURNING id", [from, to]);
    renamed += r.rowCount;
  }
  const dd = await c.query(
    `DELETE FROM dishes WHERE name = ANY($1::text[]) RETURNING id`,
    [[...EXTRA]],
  );
  let restored = 0;
  for (const [name, category, kind] of RESTORE) {
    const r = await c.query(
      `INSERT INTO dishes (name, category, kind) VALUES ($1, $2, $3)
       ON CONFLICT (name, category, kind) DO NOTHING RETURNING id`,
      [name, category, kind],
    );
    restored += r.rowCount;
  }
  const dp = await c.query(
    `DELETE FROM meal_plans p
      WHERE NOT EXISTS (SELECT 1 FROM meal_plan_items i WHERE i.plan_id = p.id)
      RETURNING id`,
  );
  await c.query("COMMIT");
  console.log(
    `\n完成：删成员 ${dm.rowCount}、改名 ${renamed}、删菜 ${dd.rowCount}、补菜 ${restored}、清孤立餐次 ${dp.rowCount}`,
  );
} catch (e) {
  await c.query("ROLLBACK");
  console.error("回滚：", e.message);
  await c.end();
  process.exit(1);
}

// 复核
const after = await c.query("SELECT id, name FROM members ORDER BY id");
const dishCount = await c.query("SELECT count(*)::int AS n FROM dishes");
const planCount = await c.query("SELECT count(*)::int AS n FROM meal_plans");
const seedNames = await c.query(
  `SELECT count(*)::int AS n FROM dishes WHERE name IN ('包子','手抓饼','小笼包')`,
);
console.log("\n【复核】");
console.log(`  成员：${after.rows.length ? after.rows.map((r) => `${r.id}:${r.name}`).join("  ") : "（无，正常）"}`);
console.log(`  菜品数：${dishCount.rows[0].n}（预置清单 72）`);
console.log(`  关键菜存在：${seedNames.rows[0].n}/3`);
console.log(`  餐次：${planCount.rows[0].n}`);

await c.end();
