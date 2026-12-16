/**
 * 日期工具：全部用「家庭所在时区」的 YYYY-MM-DD 字符串。
 *
 * 为什么不依赖 TZ 环境变量：Vercel 的 `TZ` 是保留变量，不允许用户设置，
 * 默认就是 UTC。直接 `new Date().getDate()` 会在北京时间晚上 8 点后
 * 拿到"第二天"，导致用户点的菜落到错误的日期上。
 * 所以这里显式按 Asia/Shanghai 计算，不信任运行环境的时区。
 */

export const HOME_TZ = "Asia/Shanghai";
const TZ_OFFSET_MIN = 8 * 60; // Asia/Shanghai 无夏令时，固定 UTC+8

/** 把某个瞬间换算成家庭时区的年月日 */
function partsInHomeTz(d: Date): { y: number; m: number; day: number } {
  const shifted = new Date(d.getTime() + TZ_OFFSET_MIN * 60_000);
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function toISO(d: Date): string {
  const { y, m, day } = partsInHomeTz(d);
  return `${y}-${pad(m)}-${pad(day)}`;
}

/** 解析成「家庭时区当天 00:00」对应的 Date，仅用于本地日期运算 */
export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  // 用 UTC 构造 + 偏移回退，避免宿主时区干扰
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1) - TZ_OFFSET_MIN * 60_000);
}

export function todayISO(): string {
  return toISO(new Date());
}

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const base = Date.UTC(y, (m ?? 1) - 1, d ?? 1);
  const next = new Date(base + n * 86_400_000);
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export function addMonths(iso: string, n: number): string {
  const [y, m] = iso.split("-").map(Number);
  const base = new Date(Date.UTC(y, (m ?? 1) - 1 + n, 1));
  return `${base.getUTCFullYear()}-${pad(base.getUTCMonth() + 1)}`;
}

const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

/** 星期几（0=周日），按 UTC 日期算，不受宿主时区影响 */
function weekdayIndex(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1)).getUTCDay();
}

export function weekdayLabel(iso: string): string {
  return `周${WEEK[weekdayIndex(iso)]}`;
}

export function dayNum(iso: string): string {
  return String(Number(iso.slice(8, 10)));
}

export function prettyDate(iso: string): string {
  return `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日 ${weekdayLabel(iso)}`;
}

/** 某月 42 格（6 行）的日历矩阵，第一格对齐周日 */
export function monthMatrix(month: string): string[] {
  const firstISO = `${month}-01`;
  const offset = weekdayIndex(firstISO);
  const start = addDays(firstISO, -offset);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/** 以某天为中心的 7 天（周日开头） */
export function weekOf(iso: string): string[] {
  const start = addDays(iso, -weekdayIndex(iso));
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function relativeLabel(iso: string): string | null {
  const t = todayISO();
  if (iso === t) return "今天";
  if (iso === addDays(t, 1)) return "明天";
  if (iso === addDays(t, 2)) return "后天";
  if (iso === addDays(t, -1)) return "昨天";
  return null;
}
