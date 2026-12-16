/** 共享类型、校验与常量 */

export type Category = "breakfast" | "lunch" | "dinner";
export type Kind = "dish" | "dessert";

/**
 * 菜品下的第二级分类。只对 kind = "dish" 生效；
 * 甜点本身就是一类，course 存空串。
 */
export type Course = "staple" | "veg" | "meat" | "soup";

/** 存进库里的 course：甜点是 "" */
export type CourseValue = Course | "";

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

/** 展示顺序：先主食，再菜，最后汤 */
export const COURSES: Course[] = ["staple", "veg", "meat", "soup"];

export const COURSE_LABEL: Record<Course, string> = {
  staple: "主食",
  veg: "素菜",
  meat: "荤菜",
  soup: "汤品",
};

export const COURSE_ICON: Record<Course, string> = {
  staple: "🍚",
  veg: "🥬",
  meat: "🍖",
  soup: "🍲",
};

export function isCategory(v: unknown): v is Category {
  return v === "breakfast" || v === "lunch" || v === "dinner";
}

export function isKind(v: unknown): v is Kind {
  return v === "dish" || v === "dessert";
}

export function isCourse(v: unknown): v is Course {
  return v === "staple" || v === "veg" || v === "meat" || v === "soup";
}

/**
 * 把库里的 course 归一：甜点永远是空，菜品非法值当空（未分类）。
 * 老数据在回填前会是空串，界面按「未分类」兜底，不会报错。
 */
export function courseOf(kind: Kind, course: unknown): CourseValue {
  if (kind === "dessert") return "";
  return isCourse(course) ? course : "";
}

export interface Dish {
  id: number;
  name: string;
  category: Category;
  kind: Kind;
  course: CourseValue;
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
