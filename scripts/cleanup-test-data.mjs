/**
 * 清理 Neon 里的走查测试数据。
 *
 * 本地 dev 连的是 .env.local 里的 DATABASE_URL（Neon），不是 .data/pglite，
 * 所以测试数据都在 Neon 上。
 *
 * 只删：
 *   成员：名字以 分类 / 排查 / 存排查 / 走查 / 存排查 开头，或名字是乱码
 *   菜品：名字以 清炒时蔬 开头且带数字后缀的（seed 里那道「清炒时蔬」保留）
 *
 * 用法：
 *   node scripts/cleanup-test-data.mjs          # 只看，不删
 *   node scripts/cleanup-test-data.mjs --apply  # 真删
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const { Client } = pg;
const APPLY = process.argv.includes("--apply");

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

const url = env.DATABASE_URL;
if (!url) {
  console.error("没有 DATABASE_URL");
  process.exit(1);
}
console.log("库:", new URL(url).host, APPLY ? "（真删）" : "（只看，加 --apply 才删）");

const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();

const MEMBER_LIKE = ["分类%", "排查%", "存排查%", "走查%", "验发%", "????%"];
const memberSql = MEMBER_LIKE.map((_, i) => `name LIKE $${i + 1}`).join(" OR ");

const members = await client.query(
  `SELECT id, name FROM members WHERE ${memberSql} ORDER BY id`,
  MEMBER_LIKE,
);
console.log(`\n测试成员 ${members.rows.length} 个:`);
for (const m of members.rows) console.log(`  #${m.id} ${m.name}`);

// 测试菜品：带数字后缀的「清炒时蔬XXXX」，seed 里那道纯「清炒时蔬」不动
const dishes = await client.query(
  `SELECT id, name, category, kind FROM dishes
   WHERE name ~ '^清炒时蔬[0-9]+$' ORDER BY id`,
);
console.log(`\n测试菜品 ${dishes.rows.length} 道:`);
for (const d of dishes.rows) console.log(`  #${d.id} ${d.name} (${d.category}/${d.kind})`);

// 顺带看看还剩什么，确认没伤到正式数据
const keep = await client.query(
  `SELECT count(*)::int AS n FROM dishes WHERE archived = false`,
);
console.log(`\n当前在册菜品 ${keep.rows[0].n} 道`);

if (!APPLY) {
  console.log("\n没加 --apply，什么都没删。");
  await client.end();
  process.exit(0);
}

const mIds = members.rows.map((r) => r.id);
if (mIds.length) {
  await client.query(
    `DELETE FROM meal_plan_items WHERE plan_id IN (SELECT id FROM meal_plans WHERE member_id = ANY($1::int[]))`,
    [mIds],
  );
  await client.query(`DELETE FROM meal_plans WHERE member_id = ANY($1::int[])`, [mIds]);
  await client.query(`DELETE FROM push_logs WHERE member_id = ANY($1::int[])`, [mIds]);
  await client.query(`DELETE FROM members WHERE id = ANY($1::int[])`, [mIds]);
}

const dIds = dishes.rows.map((r) => r.id);
if (dIds.length) {
  await client.query(`DELETE FROM meal_plan_items WHERE dish_id = ANY($1::int[])`, [dIds]);
  await client.query(`DELETE FROM dishes WHERE id = ANY($1::int[])`, [dIds]);
}

const after = await client.query(
  `SELECT (SELECT count(*)::int FROM dishes WHERE archived = false) AS dishes,
          (SELECT count(*)::int FROM members) AS members,
          (SELECT count(*)::int FROM meal_plans) AS plans`,
);
console.log("\n清理后:", JSON.stringify(after.rows[0]));

await client.end();
