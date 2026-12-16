export type Category = "breakfast" | "lunch" | "dinner";
export type Kind = "dish" | "dessert";

export const CATEGORIES: Category[] = ["breakfast", "lunch", "dinner"];

export const CATEGORY_LABEL: Record<Category, string> = {
  breakfast: "早餐",
  lunch: "中餐",
  dinner: "晚餐",
};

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

/** YYYY-MM-DD */
export function todayISO(): string {
  const now = new Date();
  // 以服务器本地时区为准，Vercel 上会设置 TZ=Asia/Shanghai
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isValidDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00`));
}
