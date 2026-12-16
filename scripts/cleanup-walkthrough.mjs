/**
 * 清掉界面走查留下的测试成员及其餐次。
 *
 * 只按名字模式匹配，不碰真实家人：
 *   - 走查*  ← ui-check-prod.mjs
 *   - 诊断*  ← diag-login.mjs
 *   - 不透明度* ← diag-desktop.mjs
 *
 * 默认只预览，加 --apply 才真删。
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const { Client } = pg;

const PATTERNS = ["走查%", "诊断%", "不透明度%"];

function env(file) {
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

const apply = process.argv.includes("--apply");
const { DATABASE_URL } = env(".env.local");

const c = new Client({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });
await c.connect();

const cond = PATTERNS.map((_, i) => `name LIKE $${i + 1}`).join(" OR ");
const members = await c.query(`SELECT id, name FROM members WHERE ${cond} ORDER BY id`, PATTERNS);

console.log(`测试成员 ${members.rowCount} 个：`);
for (const m of members.rows) console.log(`  #${m.id} ${m.name}`);

if (members.rowCount === 0) {
  console.log("\n没有需要清理的成员。");
} else {
  const ids = members.rows.map((m) => m.id);

  // 这些成员名下的餐次（meal_plans 通过 member_id 关联）
  const plans = await c.query(
    `SELECT count(*)::int AS n FROM meal_plans WHERE member_id = ANY($1::int[])`,
    [ids],
  );
  console.log(`\n关联餐次 ${plans.rows[0].n} 条`);

  if (apply) {
    // meal_plan_items 由外键 ON DELETE CASCADE 带走
    const del = await c.query(`DELETE FROM members WHERE id = ANY($1::int[]) RETURNING id`, [ids]);
    console.log(`\n已删除成员 ${del.rowCount} 个`);
  } else {
    console.log("\n（预览模式，加 --apply 才真删）");
  }
}

// 收尾对账
const final = await c.query(`
  SELECT
    (SELECT count(*)::int FROM members)  AS members,
    (SELECT count(*)::int FROM dishes)   AS dishes,
    (SELECT count(*)::int FROM meal_plans) AS plans,
    (SELECT count(*)::int FROM push_logs)  AS logs
`);
console.log("\n库状态：", final.rows[0]);

await c.end();
