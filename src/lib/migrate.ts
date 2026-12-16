import { exec, query } from "./db";
import { SCHEMA_SQL } from "./schema";
import type { Category, Course, Kind } from "./types";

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
  await backfillCourses();
}

/** 三元组：[菜名, 餐次, 品类, 二级分类]；甜点没有二级分类，固定 "" */
type SeedRow = [string, Category, Kind, Course | ""];

const SEED: SeedRow[] = [
  // 早餐 · 菜品
  ["小笼包", "breakfast", "dish", "staple"],
  ["包子", "breakfast", "dish", "staple"],
  ["手抓饼", "breakfast", "dish", "staple"],
  ["煎饼果子", "breakfast", "dish", "staple"],
  ["豆浆", "breakfast", "dish", "soup"],
  ["油条", "breakfast", "dish", "staple"],
  ["白粥", "breakfast", "dish", "staple"],
  ["皮蛋瘦肉粥", "breakfast", "dish", "staple"],
  ["小米南瓜粥", "breakfast", "dish", "staple"],
  ["水煮蛋", "breakfast", "dish", "meat"],
  ["煎蛋", "breakfast", "dish", "meat"],
  ["蒸红薯", "breakfast", "dish", "staple"],
  ["玉米", "breakfast", "dish", "staple"],
  ["牛奶麦片", "breakfast", "dish", "staple"],
  ["馄饨", "breakfast", "dish", "staple"],
  ["阳春面", "breakfast", "dish", "staple"],
  ["三明治", "breakfast", "dish", "staple"],
  ["葱油拌面", "breakfast", "dish", "staple"],
  // 早餐 · 甜点
  ["豆沙包", "breakfast", "dessert", ""],
  ["奶黄包", "breakfast", "dessert", ""],
  ["桂花糕", "breakfast", "dessert", ""],
  ["酸奶", "breakfast", "dessert", ""],
  ["水果拼盘", "breakfast", "dessert", ""],
  ["蛋挞", "breakfast", "dessert", ""],

  // 中餐 · 菜品
  ["番茄炒蛋", "lunch", "dish", "meat"],
  ["青椒肉丝", "lunch", "dish", "meat"],
  ["鱼香肉丝", "lunch", "dish", "meat"],
  ["宫保鸡丁", "lunch", "dish", "meat"],
  ["红烧肉", "lunch", "dish", "meat"],
  ["糖醋排骨", "lunch", "dish", "meat"],
  ["可乐鸡翅", "lunch", "dish", "meat"],
  ["清蒸鲈鱼", "lunch", "dish", "meat"],
  ["麻婆豆腐", "lunch", "dish", "veg"],
  ["蒜蓉西兰花", "lunch", "dish", "veg"],
  ["清炒时蔬", "lunch", "dish", "veg"],
  ["酸辣土豆丝", "lunch", "dish", "veg"],
  ["干煸豆角", "lunch", "dish", "veg"],
  ["凉拌黄瓜", "lunch", "dish", "veg"],
  ["紫菜蛋花汤", "lunch", "dish", "soup"],
  ["冬瓜排骨汤", "lunch", "dish", "soup"],
  ["西红柿鸡蛋面", "lunch", "dish", "staple"],
  ["扬州炒饭", "lunch", "dish", "staple"],
  ["饺子", "lunch", "dish", "staple"],
  ["牛肉盖饭", "lunch", "dish", "staple"],
  // 中餐 · 甜点
  ["冰糖炖雪梨", "lunch", "dessert", ""],
  ["银耳莲子羹", "lunch", "dessert", ""],
  ["绿豆汤", "lunch", "dessert", ""],
  ["红豆沙", "lunch", "dessert", ""],
  ["西瓜", "lunch", "dessert", ""],

  // 晚餐 · 菜品
  ["红烧带鱼", "dinner", "dish", "meat"],
  ["回锅肉", "dinner", "dish", "meat"],
  ["土豆炖牛腩", "dinner", "dish", "meat"],
  ["白灼虾", "dinner", "dish", "meat"],
  ["香煎鸡排", "dinner", "dish", "meat"],
  ["蒜香排骨", "dinner", "dish", "meat"],
  ["香菇青菜", "dinner", "dish", "veg"],
  ["蚝油生菜", "dinner", "dish", "veg"],
  ["地三鲜", "dinner", "dish", "veg"],
  ["韭菜炒蛋", "dinner", "dish", "meat"],
  ["西红柿牛腩汤", "dinner", "dish", "soup"],
  ["玉米排骨汤", "dinner", "dish", "soup"],
  ["水煮鱼", "dinner", "dish", "meat"],
  ["蒸蛋羹", "dinner", "dish", "meat"],
  ["家常豆腐", "dinner", "dish", "veg"],
  ["炒河粉", "dinner", "dish", "staple"],
  ["咖喱鸡饭", "dinner", "dish", "staple"],
  ["小米粥配小菜", "dinner", "dish", "staple"],
  // 晚餐 · 甜点
  ["芒果班戟", "dinner", "dessert", ""],
  ["双皮奶", "dinner", "dessert", ""],
  ["酒酿圆子", "dinner", "dessert", ""],
  ["烤布丁", "dinner", "dessert", ""],
  ["苹果", "dinner", "dessert", ""],
];

async function seedDishes() {
  const { rows } = await query<{ n: string }>("SELECT count(*)::text AS n FROM dishes");
  if (Number(rows[0]?.n ?? "0") > 0) return;

  const values: string[] = [];
  const params: unknown[] = [];
  SEED.forEach(([name, category, kind, course], i) => {
    const base = i * 4;
    values.push(`($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4})`);
    params.push(name, category, kind, course);
  });
  await query(
    `INSERT INTO dishes (name, category, kind, course) VALUES ${values.join(", ")}
     ON CONFLICT DO NOTHING`,
    params,
  );
}

/**
 * 给「加二级分类之前就存在」的菜补 course。
 *
 * 老库的 72 道预置菜 course 都是空串（加列时的默认值），
 * 重新 seed 不会触发（表非空就 return），所以按名字补一次。
 * 条件里带 course = '' —— 只填空值，用户自己归过类的绝不覆盖，
 * 每次启动都跑也是安全的。
 */
async function backfillCourses() {
  const rows = SEED.filter(([, , kind, course]) => kind === "dish" && course !== "");
  if (rows.length === 0) return;

  const values: string[] = [];
  const params: unknown[] = [];
  rows.forEach(([name, category, , course], i) => {
    const base = i * 3;
    values.push(`($${base + 1}, $${base + 2}, $${base + 3})`);
    params.push(name, category, course);
  });

  await query(
    `UPDATE dishes d SET course = v.course
       FROM (VALUES ${values.join(", ")}) AS v(name, category, course)
      WHERE d.name = v.name
        AND d.category = v.category
        AND d.kind = 'dish'
        AND d.course = ''`,
    params,
  );
}
