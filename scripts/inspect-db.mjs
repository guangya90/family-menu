/**
 * 只读体检：确认「本地 dev 到底连的是哪个库」，以及测试数据长什么样。
 * 不删任何东西。
 *
 * 背景：.env.local 里被 vercel env pull 写进了 Neon 的 DATABASE_URL，
 * 所以 next dev 其实连的是 Neon（不是 .data/pglite）。判断依据就是这里查到的表结构。
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const { Client } = pg;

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
const host = new URL(url).host;
console.log("连接:", host);

const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();

const t = await client.query(
  `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
);
console.log("表:", t.rows.map((r) => r.tablename).join(", "));

const cols = await client.query(
  `SELECT column_name FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'dishes' ORDER BY ordinal_position`,
);
console.log("dishes 列:", cols.rows.map((r) => r.column_name).join(", "));

const dishCount = await client.query(
  `SELECT count(*)::int AS n FROM dishes WHERE archived = false`,
);
console.log("在册菜品:", dishCount.rows[0].n);

const courseDist = await client.query(
  `SELECT category, kind, coalesce(nullif(course, ''), '(空)') AS course, count(*)::int AS n
   FROM dishes WHERE archived = false
   GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
);
console.log("分类分布:");
for (const r of courseDist.rows) {
  console.log(`  ${r.category}/${r.kind}/${r.course} = ${r.n}`);
}

const seed = await client.query(
  `SELECT id, name, category, kind, course, archived FROM dishes WHERE name = '清炒时蔬'`,
);
console.log("清炒时蔬:", JSON.stringify(seed.rows));

const members = await client.query(
  `SELECT m.id, m.name,
          (SELECT count(*)::int FROM meal_plans p WHERE p.member_id = m.id) AS plans,
          (SELECT count(*)::int FROM push_logs g WHERE g.member_id = m.id) AS logs
   FROM members m ORDER BY m.id`,
);
console.log("成员:");
for (const r of members.rows) {
  console.log(`  #${r.id} ${r.name}  点菜 ${r.plans} 条 / 推送日志 ${r.logs} 条`);
}

await client.end();
