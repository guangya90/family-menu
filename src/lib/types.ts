/** 共享类型、校验与常量 */

export type Category = "breakfast" | "lunch" | "dinner";
export type Kind = "dish" | "dessert";

export const CATEGORIES: Category[] = ["breakfast", "lunch", "dinner"];

export const CATEGORY_LABEL: Record<Category, string> = {
  breakfast: "早餐",
  lunch: "中餐",
  dinner: "晚餐",
};

/** 客户端用的短别名，和 CATEGORY_LABEL 是同一份数据 */
export const CAT_LABEL = CATEGORY_LABEL;

export const KIND_LABEL: Record<Kind, string> = {
  dish: "菜品",
  dessert: "甜点",
};

export function isCategory(v: unknown): v is Category {
  return v === "breakfast" || v === "lunch" || v === "dinner";
}

export function isKind(v: unknown): v is Kind {
  return v === "dish" || v === "dessert";
}

export interface Dish {
  id: number;
  name: string;
  category: Category;
  kind: Kind;
  note: string;
  archived: boolean;
}

export interface MealPlan {
  category: Category;
  note: string;
  dishIds: number[];
}

/**
 * 当前日期（家庭时区）。
 *
 * 重新导出 date.ts 的实现，而不是用 `new Date().getDate()`：
 * Vercel 的 `TZ` 是保留变量、不允许设置，默认 UTC，直接取本地日期
 * 会在北京时间 20:00 之后变成"明天"，把菜点错日期。
 */
export { todayISO } from "./date";

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  // 排除 2 月 30 日这类溢出日期
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}
