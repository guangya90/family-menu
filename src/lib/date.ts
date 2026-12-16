/** 日期工具：全部用本地时区的 YYYY-MM-DD 字符串，避免 UTC 偏移踩坑 */

export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function todayISO(): string {
  return toISO(new Date());
}

export function addDays(iso: string, n: number): string {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export function addMonths(iso: string, n: number): string {
  const d = fromISO(`${iso.slice(0, 7)}-01`);
  d.setMonth(d.getMonth() + n);
  return toISO(d).slice(0, 7);
}

const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

export function weekdayLabel(iso: string): string {
  return `周${WEEK[fromISO(iso).getDay()]}`;
}

export function dayNum(iso: string): string {
  return String(fromISO(iso).getDate());
}

export function prettyDate(iso: string): string {
  const d = fromISO(iso);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${weekdayLabel(iso)}`;
}

/** 某月 42 格（6 行）的日历矩阵，第一格对齐周日 */
export function monthMatrix(month: string): string[] {
  const first = fromISO(`${month}-01`);
  const startOffset = first.getDay();
  const start = new Date(first);
  start.setDate(start.getDate() - startOffset);
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return toISO(d);
  });
}

/** 以某天为中心的 7 天（周日开头） */
export function weekOf(iso: string): string[] {
  const d = fromISO(iso);
  const start = new Date(d);
  start.setDate(start.getDate() - d.getDay());
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(start);
    x.setDate(x.getDate() + i);
    return toISO(x);
  });
}

export function relativeLabel(iso: string): string | null {
  const t = todayISO();
  if (iso === t) return "今天";
  if (iso === addDays(t, 1)) return "明天";
  if (iso === addDays(t, 2)) return "后天";
  if (iso === addDays(t, -1)) return "昨天";
  return null;
}
