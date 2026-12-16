/**
 * 把误删的初始菜品补回来。
 * 只针对 migrate.ts 的 SEED 里存在、但库里已经没了的菜。
 */
import { PGlite } from "@electric-sql/pglite";

const db = await PGlite.create({ dataDir: ".data/pglite" });

const rows = await db.query(
  `INSERT INTO dishes (name, category, kind, course)
   VALUES ('清炒时蔬', 'lunch', 'dish', 'veg')
   ON CONFLICT (name, category, kind) DO UPDATE SET archived = false
   RETURNING id, name, course`,
);
console.log("恢复:", JSON.stringify(rows.rows));

const c = await db.query(
  `SELECT category, kind, count(*)::int AS n
   FROM dishes WHERE archived = false
   GROUP BY category, kind ORDER BY category, kind`,
);
console.log("分布:", JSON.stringify(c.rows));

const total = await db.query(
  `SELECT count(*)::int AS n FROM dishes WHERE archived = false`,
);
console.log("菜品总数:", total.rows[0].n);

await db.close();
