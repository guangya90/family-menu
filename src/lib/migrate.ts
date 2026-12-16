import { exec, query } from "./db";
import { SCHEMA_SQL } from "./schema";

let migrated: Promise<void> | null = null;

/**
 * 建表 + 预置数据。进程内只跑一次；SQL 本身幂等，多实例并发也安全。
 */
export function ensureSchema(): Promise<void> {
  if (!migrated) {
    migrated = runMigration().catch((err) => {
      migrated = null;
      throw err;
    });
  }
  return migrated;
}

async function runMigration() {
  await exec(SCHEMA_SQL);
  await seedDishes();
}

const SEED: Array<[string, "breakfast" | "lunch" | "dinner", "dish" | "dessert"]> = [
  // 早餐 · 菜品
  ["小笼包", "breakfast", "dish"],
  ["包子", "breakfast", "dish"],
  ["手抓饼", "breakfast", "dish"],
  ["煎饼果子", "breakfast", "dish"],
  ["豆浆", "breakfast", "dish"],
  ["油条", "breakfast", "dish"],
  ["白粥", "breakfast", "dish"],
  ["皮蛋瘦肉粥", "breakfast", "dish"],
  ["小米南瓜粥", "breakfast", "dish"],
  ["水煮蛋", "breakfast", "dish"],
  ["煎蛋", "breakfast", "dish"],
  ["蒸红薯", "breakfast", "dish"],
  ["玉米", "breakfast", "dish"],
  ["牛奶麦片", "breakfast", "dish"],
  ["馄饨", "breakfast", "dish"],
  ["阳春面", "breakfast", "dish"],
  ["三明治", "breakfast", "dish"],
  ["葱油拌面", "breakfast", "dish"],
  // 早餐 · 甜点
  ["豆沙包", "breakfast", "dessert"],
  ["奶黄包", "breakfast", "dessert"],
  ["桂花糕", "breakfast", "dessert"],
  ["酸奶", "breakfast", "dessert"],
  ["水果拼盘", "breakfast", "dessert"],
  ["蛋挞", "breakfast", "dessert"],

  // 中餐 · 菜品
  ["番茄炒蛋", "lunch", "dish"],
  ["青椒肉丝", "lunch", "dish"],
  ["鱼香肉丝", "lunch", "dish"],
  ["宫保鸡丁", "lunch", "dish"],
  ["红烧肉", "lunch", "dish"],
  ["糖醋排骨", "lunch", "dish"],
  ["可乐鸡翅", "lunch", "dish"],
  ["清蒸鲈鱼", "lunch", "dish"],
  ["麻婆豆腐", "lunch", "dish"],
  ["蒜蓉西兰花", "lunch", "dish"],
  ["清炒时蔬", "lunch", "dish"],
  ["酸辣土豆丝", "lunch", "dish"],
  ["干煸豆角", "lunch", "dish"],
  ["凉拌黄瓜", "lunch", "dish"],
  ["紫菜蛋花汤", "lunch", "dish"],
  ["冬瓜排骨汤", "lunch", "dish"],
  ["西红柿鸡蛋面", "lunch", "dish"],
  ["扬州炒饭", "lunch", "dish"],
  ["饺子", "lunch", "dish"],
  ["牛肉盖饭", "lunch", "dish"],
  // 中餐 · 甜点
  ["冰糖炖雪梨", "lunch", "dessert"],
  ["银耳莲子羹", "lunch", "dessert"],
  ["绿豆汤", "lunch", "dessert"],
  ["红豆沙", "lunch", "dessert"],
  ["西瓜", "lunch", "dessert"],

  // 晚餐 · 菜品
  ["红烧带鱼", "dinner", "dish"],
  ["回锅肉", "dinner", "dish"],
  ["土豆炖牛腩", "dinner", "dish"],
  ["白灼虾", "dinner", "dish"],
  ["香煎鸡排", "dinner", "dish"],
  ["蒜香排骨", "dinner", "dish"],
  ["香菇青菜", "dinner", "dish"],
  ["蚝油生菜", "dinner", "dish"],
  ["地三鲜", "dinner", "dish"],
  ["韭菜炒蛋", "dinner", "dish"],
  ["西红柿牛腩汤", "dinner", "dish"],
  ["玉米排骨汤", "dinner", "dish"],
  ["水煮鱼", "dinner", "dish"],
  ["蒸蛋羹", "dinner", "dish"],
  ["家常豆腐", "dinner", "dish"],
  ["炒河粉", "dinner", "dish"],
  ["咖喱鸡饭", "dinner", "dish"],
  ["小米粥配小菜", "dinner", "dish"],
  // 晚餐 · 甜点
  ["芒果班戟", "dinner", "dessert"],
  ["双皮奶", "dinner", "dessert"],
  ["酒酿圆子", "dinner", "dessert"],
  ["烤布丁", "dinner", "dessert"],
  ["苹果", "dinner", "dessert"],
];

async function seedDishes() {
  const { rows } = await query<{ n: string }>("SELECT count(*)::text AS n FROM dishes");
  if (Number(rows[0]?.n ?? "0") > 0) return;

  const values: string[] = [];
  const params: unknown[] = [];
  SEED.forEach(([name, category, kind], i) => {
    const base = i * 3;
    values.push(`($${base + 1}, $${base + 2}, $${base + 3})`);
    params.push(name, category, kind);
  });
  await query(
    `INSERT INTO dishes (name, category, kind) VALUES ${values.join(", ")} ON CONFLICT DO NOTHING`,
    params,
  );
}
