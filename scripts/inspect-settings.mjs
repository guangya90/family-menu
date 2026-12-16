/**
 * 只读：看 settings 表里配了哪些推送通道（密钥打码）。
 */
import { readFileSync } from "node:fs";
import pg from "pg";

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

const r = await client.query(`SELECT key, value FROM settings ORDER BY key`);
console.log(`settings 共 ${r.rows.length} 条:`);
for (const row of r.rows) {
  const v = row.value ?? "";
  const shown =
    v.length > 24 ? `${v.slice(0, 18)}…(${v.length} 字符)` : v;
  console.log(`  ${row.key} = ${shown}`);
}

await client.end();
