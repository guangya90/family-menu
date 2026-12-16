const fs = require("fs");
const s = fs.readFileSync("src/lib/migrate.ts", "utf8");
const names = [...s.matchAll(/\["([^"]+)", "(breakfast|lunch|dinner)"/g)].map((m) => m[1]);
console.log("seed count:", names.length);
console.log("first 8:", names.slice(0, 8).join(" | "));
const bad = names.filter((n) => n.includes("\uFFFD"));
console.log("replacement chars:", bad.length);
// 检查是否出现典型的 UTF-8 被当 GBK 解码后的乱码字符
const mojibake = names.filter((n) => /[\u00C0-\u00FF\uFFFD]/.test(n));
console.log("suspicious:", mojibake.slice(0, 10));
