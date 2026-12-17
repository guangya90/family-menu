/**
 * 运行环境判断，集中一处。
 *
 * 为什么需要这个文件：项目原本用 `process.env.VERCEL` 判断"线上"，
 * 那是 Vercel 独有的变量。迁到腾讯 EdgeOne 后它恒为 undefined，
 * 结果线上会被误判成本地 —— 数据库退化成 PGlite 写只读目录（数据丢失）、
 * 会话密钥退化成仓库里的公开字符串（可伪造登录）。两类故障都不报错，
 * 只在运行时表现为"数据莫名消失""谁都能登进来"，很难排查。
 *
 * 所以这里改用一组与平台无关的信号，命中任一即视为线上。
 */

/** 本地想用 `next start` 跑生产构建时，显式允许本地驱动（数据库 / 开发密钥） */
function explicitlyLocal() {
  const v = process.env.ALLOW_PGLITE;
  return v === "1" || v === "true";
}

/** 是否跑在线上（Serverless / 容器）而不是本机 `next dev` */
export function isDeployed(): boolean {
  if (explicitlyLocal()) return false;
  const env = process.env;
  if (env.NODE_ENV === "production") return true;
  // 各平台自带的标识
  if (env.VERCEL || env.EO_ENV || env.EDGEONE_ENV || env.TENCENTCLOUD_RUNENV) return true;
  // AWS Lambda（Vercel / Netlify / EdgeOne 的部分函数底层都可能是）
  if (env.AWS_LAMBDA_FUNCTION_NAME || env.AWS_EXECUTION_ENV) return true;
  // Serverless 通用的只读代码目录
  if (env.LAMBDA_TASK_ROOT) return true;
  return false;
}
