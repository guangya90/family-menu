/**
 * 数据库访问层。
 *
 * 两种驱动，同一套 SQL：
 *  - 线上：设置了 DATABASE_URL → node-postgres 连接 Neon 等托管 Postgres
 *  - 本地开发：没有 DATABASE_URL → PGlite（WASM 版真 Postgres，落盘在 .data/pglite）
 *
 * 这样本地不需要装 Postgres/Docker，也能用一模一样的 SQL 和类型。
 */

export type Row = Record<string, unknown>;

export interface QueryResult<T = Row> {
  rows: T[];
}

interface Driver {
  query<T = Row>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  /** 多语句 DDL，用简单查询协议，不经过 prepared statement */
  exec(sql: string): Promise<void>;
}

let driverPromise: Promise<Driver> | null = null;

/**
 * 不同接入方式给的变量名不一样，按优先级找：
 *  - DATABASE_URL      自己建 Neon / Supabase 时手填
 *  - POSTGRES_URL      Vercel 的 Neon 集成（新版）
 *  - DATABASE_URL_UNPOOLED  Neon 集成给的直连串（不经过 pgbouncer）
 */
function connectionString(): string {
  for (const key of ["DATABASE_URL", "POSTGRES_URL", "DATABASE_URL_UNPOOLED"]) {
    const v = process.env[key]?.trim();
    if (v) return v;
  }
  return "";
}

function hasDatabaseUrl() {
  return connectionString() !== "";
}

/**
 * 是否跑在线上（Serverless / 容器）而不是本机 `next dev`。
 *
 * 别再用 `process.env.VERCEL`：它只在 Vercel 存在，迁到 EdgeOne 后为 undefined，
 * 会把线上误判成本地 → 走 PGlite → 数据写到只读的代码目录，表现为"能登录但数据消失"。
 * 这里用一组与平台无关的信号：只要命中任一，就认为在线上。
 */
function isDeployed(): boolean {
  const env = process.env;
  // 逃生口：本地想用 `next start` 跑生产构建时，显式允许 PGlite
  if (env.ALLOW_PGLITE === "1" || env.ALLOW_PGLITE === "true") return false;
  if (env.NODE_ENV === "production") return true;
  // 各平台自带的标识，命中即为线上
  if (env.VERCEL || env.EO_ENV || env.EDGEONE_ENV || env.TENCENTCLOUD_RUNENV) return true;
  // AWS Lambda（Vercel / Netlify / EdgeOne 的部分函数底层都可能是）
  if (env.AWS_LAMBDA_FUNCTION_NAME || env.AWS_EXECUTION_ENV) return true;
  // Serverless 通用的只读代码目录
  if (env.LAMBDA_TASK_ROOT) return true;
  return false;
}

async function createPgDriver(): Promise<Driver> {
  const { Pool } = await import("pg");
  const conn = connectionString();
  const pool = new Pool({
    connectionString: conn,
    // Serverless 场景每个实例只留少量连接，避免把数据库连接数打满
    max: Number(process.env.PGPOOL_MAX ?? 1),
    // 连接串自己写了 sslmode 就交给 pg 解析，否则对云数据库默认放行自签证书
    ssl: conn.includes("sslmode=") ? undefined : { rejectUnauthorized: false },
  });
  return {
    async query<T = Row>(sql: string, params?: unknown[]) {
      const res = await pool.query(sql, params as unknown[]);
      return { rows: res.rows as T[] };
    },
    async exec(sql: string) {
      // 不带参数时 node-postgres 走简单查询协议，可以一次执行多条语句
      await pool.query(sql);
    },
  };
}

async function createPgliteDriver(): Promise<Driver> {
  // PGlite 把数据写在本地磁盘。线上（Vercel / EdgeOne 等 Serverless）的代码目录是只读的、
  // /tmp 每次冷启动就没了，所以线上必须有 DATABASE_URL。
  // 这里提前拦住，免得线上表现成"能登录但数据莫名消失"。
  //
  // 判断依据不能用 process.env.VERCEL：那是 Vercel 独有的，换到 EdgeOne 就没有了，
  // 会静默退化成 PGlite → 线上数据全部丢失且不报错。改成"只要不是本地开发就算线上"。
  if (isDeployed()) {
    throw new Error(
      "线上缺少 DATABASE_URL：请在部署平台的环境变量里配置 Postgres（Neon）连接串",
    );
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const path = await import("node:path");
  const fs = await import("node:fs");
  const dataDir = path.join(process.cwd(), ".data", "pglite");
  fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  const db = new PGlite(dataDir);
  await db.waitReady;
  return {
    async query<T = Row>(sql: string, params?: unknown[]) {
      const res = await db.query<T>(sql, params as unknown[]);
      return { rows: res.rows };
    },
    async exec(sql: string) {
      await db.exec(sql);
    },
  };
}

function getDriver(): Promise<Driver> {
  if (!driverPromise) {
    driverPromise = hasDatabaseUrl() ? createPgDriver() : createPgliteDriver();
  }
  return driverPromise;
}

export async function query<T = Row>(
  sql: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  const driver = await getDriver();
  return driver.query<T>(sql, params);
}

/** 取一行，没有返回 null */
export async function one<T = Row>(
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const { rows } = await query<T>(sql, params);
  return rows[0] ?? null;
}

/** 执行多语句 DDL（建表用） */
export async function exec(sql: string): Promise<void> {
  const driver = await getDriver();
  await driver.exec(sql);
}

export function usingPglite() {
  return !hasDatabaseUrl();
}
