/**
 * 清理走查过程中造出来的测试数据。
 *
 * 本地 dev 用 PGlite（.data/pglite），所以这里直接开 PGlite 读同一个目录；
 * 线上/Neon 的情况另走 DATABASE_URL（如果这个环境变量真的指向本套表）。
 *
 * 只删名字带这些前缀的，正式数据一律不碰：
 *   成员：分类 / 排查 / 存排查 / 走查
 *   菜品：清炒时蔬
 *
 * 用法：node scripts/cleanup-course-test.mjs
 */
import { existsSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const MEMBER_PREFIXES = ["分类", "排查", "存排查", "走查"];
const DISH_PREFIXES = ["清炒时蔬"];

const PGLITE_DIR = ".data/pglite";
if (!existsSync(PGLITE_DIR)) {
  console.error(`没有找到 ${PGLITE_DIR}，本地不是 PGlite 存储。`);
  process.exit(1);
}

const db = await PGlite.create({ dataDir: PGLITE_DIR });

// 先看表在不在，别对着空库一顿 DELETE
const t = await db.query(
  `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
);
const have = new Set(t.rows.map((r) => r.tablename));
if (!have.has("meal_plans")) {
  console.error(`库里没有 meal_plans（现有表：${[...have].join(", ") || "无"}）`);
  await db.close();
  process.exit(1);
}

const like = (prefixes) => prefixes.map((_, i) => `name LIKE $${i + 1}`).join(" OR ");
const args = (prefixes) => prefixes.map((p) => `${p}%`);

// 1. 测试成员：连带清掉他们的点菜记录和推送日志
const members = await db.query(
  `SELECT id, name FROM members WHERE ${like(MEMBER_PREFIXES)} ORDER BY id`,
  args(MEMBER_PREFIXES),
);
console.log("待删成员:", members.rows.map((r) => r.name).join(", ") || "无");

for (const m of members.rows) {
  await db.query(
    `DELETE FROM meal_plan_items WHERE plan_id IN (SELECT id FROM meal_plans WHERE member_id = $1)`,
    [m.id],
  );
  await db.query(`DELETE FROM meal_plans WHERE member_id = $1`, [m.id]);
  await db.query(`DELETE FROM push_logs WHERE member_id = $1`, [m.id]);
  await db.query(`DELETE FROM members WHERE id = $1`, [m.id]);
}

// 2. 测试菜品：先摘掉引用它的点菜明细，再删菜
const dishes = await db.query(
  `SELECT id, name FROM dishes WHERE ${like(DISH_PREFIXES)} ORDER BY id`,
  args(DISH_PREFIXES),
);
console.log("待删菜品:", dishes.rows.map((r) => r.name).join(", ") || "无");

for (const d of dishes.rows) {
  await db.query(`DELETE FROM meal_plan_items WHERE dish_id = $1`, [d.id]);
  await db.query(`DELETE FROM dishes WHERE id = $1`, [d.id]);
}

// 3. 报告剩下什么
const left = await db.query(
  `SELECT count(*)::int AS n FROM dishes WHERE archived = false`,
);
const leftMembers = await db.query(`SELECT count(*)::int AS n FROM members`);
console.log(
  `清理完成：剩 ${left.rows[0].n} 道菜、${leftMembers.rows[0].n} 个成员`,
);

await db.close();
