/**
 * 数据库结构（幂等，可重复执行）。
 *
 * 为什么是 TS 常量而不是 schema.sql 文件：
 * Vercel 的 Serverless 产物只包含被打包器静态分析到的依赖，
 * `readFileSync(path.join(process.cwd(), "src/lib/schema.sql"))` 是运行时拼路径，
 * 打包器追不到，线上会出现 ENOENT 直接把首屏打挂。
 * 内联成字符串就跟着函数代码一起进产物，本地和线上行为完全一致。
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS members (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  pin         TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dishes (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL CHECK (category IN ('breakfast', 'lunch', 'dinner')),
  kind        TEXT NOT NULL CHECK (kind IN ('dish', 'dessert')),
  course      TEXT NOT NULL DEFAULT '',
  note        TEXT NOT NULL DEFAULT '',
  archived    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (name, category, kind)
);

CREATE INDEX IF NOT EXISTS dishes_lookup ON dishes (category, kind, archived);

-- 二级分类（主食/素菜/荤菜/汤品）。甜点不参与，存空串。
-- 老库已经有 dishes 表，CREATE TABLE IF NOT EXISTS 不会补列，
-- 所以这里单独 ALTER；PG 不支持在 CREATE TABLE 里写 IF NOT EXISTS 的列。
ALTER TABLE dishes ADD COLUMN IF NOT EXISTS course TEXT NOT NULL DEFAULT '';
ALTER TABLE dishes DROP CONSTRAINT IF EXISTS dishes_course_check;
ALTER TABLE dishes ADD CONSTRAINT dishes_course_check
  CHECK (course IN ('', 'staple', 'veg', 'meat', 'soup'));
CREATE INDEX IF NOT EXISTS dishes_course ON dishes (category, kind, course, archived);

-- 每个成员 × 每天 × 每餐 一条；只选了一餐就只会有那一条
CREATE TABLE IF NOT EXISTS meal_plans (
  id          SERIAL PRIMARY KEY,
  member_id   INTEGER NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  plan_date   DATE NOT NULL,
  category    TEXT NOT NULL CHECK (category IN ('breakfast', 'lunch', 'dinner')),
  note        TEXT NOT NULL DEFAULT '',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (member_id, plan_date, category)
);

CREATE INDEX IF NOT EXISTS meal_plans_date ON meal_plans (plan_date);

CREATE TABLE IF NOT EXISTS meal_plan_items (
  id        SERIAL PRIMARY KEY,
  plan_id   INTEGER NOT NULL REFERENCES meal_plans (id) ON DELETE CASCADE,
  dish_id   INTEGER NOT NULL REFERENCES dishes (id) ON DELETE CASCADE,
  UNIQUE (plan_id, dish_id)
);

CREATE TABLE IF NOT EXISTS push_logs (
  id          SERIAL PRIMARY KEY,
  member_id   INTEGER REFERENCES members (id) ON DELETE SET NULL,
  plan_date   DATE NOT NULL,
  channel     TEXT NOT NULL,
  status      TEXT NOT NULL,
  detail      TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 推送渠道配置：没有环境变量时从这里读，改完即时生效不用重新部署
CREATE TABLE IF NOT EXISTS settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL DEFAULT '',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;
