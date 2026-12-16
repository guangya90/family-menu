"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Category, Course, CourseValue, Dish, Kind } from "@/lib/types";
import { COURSES, COURSE_ICON, COURSE_LABEL } from "@/lib/types";

export const CAT_LABEL: Record<Category, string> = {
  breakfast: "早餐",
  lunch: "中餐",
  dinner: "晚餐",
};

export const CAT_ICON: Record<Category, string> = {
  breakfast: "🌅",
  lunch: "☀️",
  dinner: "🌙",
};

export const KIND_LABEL: Record<Kind, string> = {
  dish: "菜品",
  dessert: "甜点",
};

/** 二级分类的常量从 types 转出去，组件只 import client 一处 */
export { COURSES, COURSE_ICON, COURSE_LABEL };

export interface CourseBucket {
  course: CourseValue;
  label: string;
  icon: string;
  dishes: Dish[];
}

/**
 * 把一组菜按二级分类分桶，顺序固定为 主食→素菜→荤菜→汤品→未分类。
 * 空桶不返回，界面就不会出现一长串"还没有…"的占位。
 */
export function groupByCourse(dishes: Dish[]): CourseBucket[] {
  const buckets: CourseBucket[] = COURSES.map((c: Course) => ({
    course: c,
    label: COURSE_LABEL[c],
    icon: COURSE_ICON[c],
    dishes: [] as Dish[],
  }));
  const loose: CourseBucket = {
    course: "",
    label: "未分类",
    icon: "🍽️",
    dishes: [] as Dish[],
  };

  for (const d of dishes) {
    const hit = buckets.find((b) => b.course === d.course);
    (hit ?? loose).dishes.push(d);
  }

  const out = buckets.filter((b) => b.dishes.length > 0);
  if (loose.dishes.length > 0) out.push(loose);
  return out;
}

export interface MealState {
  dishIds: number[];
  note: string;
}

export type DayPlans = Partial<Record<Category, MealState>>;

export function useDishes() {
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dishes", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "加载失败");
      setDishes(data.dishes as Dish[]);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { dishes, loading, error, reload, setDishes };
}

export interface CategoryBucket {
  dish: Dish[];
  dessert: Dish[];
}

export function groupedByCategory(dishes: Dish[]): Record<Category, CategoryBucket> {
  const out: Record<Category, CategoryBucket> = {
    breakfast: { dish: [], dessert: [] },
    lunch: { dish: [], dessert: [] },
    dinner: { dish: [], dessert: [] },
  };
  for (const d of dishes) {
    if (d.kind === "dessert") out[d.category].dessert.push(d);
    else out[d.category].dish.push(d);
  }
  return out;
}

export function countSelected(plans: DayPlans): number {
  return Object.values(plans).reduce((n, p) => n + (p?.dishIds.length ?? 0), 0);
}

export function useDayPlan(date: string) {
  const [plans, setPlans] = useState<DayPlans>({});
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/plans?date=${date}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "加载失败");
      const raw = (data.plans ?? {}) as Record<string, { note: string; dishIds: number[] }>;
      const next: DayPlans = {};
      for (const [cat, val] of Object.entries(raw)) {
        if (cat === "breakfast" || cat === "lunch" || cat === "dinner") {
          next[cat] = { dishIds: val.dishIds ?? [], note: val.note ?? "" };
        }
      }
      setPlans(next);
    } catch {
      setPlans({});
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { plans, setPlans, loading, reload };
}

export function useMonthMarks(month: string) {
  const [marked, setMarked] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`/api/plans?month=${month}`, { cache: "no-store" });
        const data = await res.json();
        if (!alive || !res.ok) return;
        setMarked(new Set((data.days as { d: string }[]).map((x) => x.d)));
      } catch {
        /* 打点失败不影响主流程 */
      }
    })();
    return () => {
      alive = false;
    };
  }, [month]);

  return { marked, setMarked };
}

/** 把一天的 plans 序列化成可比较的字符串，用于「有改动」判断 */
export function planSignature(plans: DayPlans): string {
  return JSON.stringify(
    Object.keys(plans)
      .sort()
      .map((k) => {
        const p = plans[k as Category]!;
        return [k, [...p.dishIds].sort((a, b) => a - b).join(","), p.note.trim()];
      }),
  );
}

export function useStickyState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setValue(JSON.parse(raw) as T);
    } catch {
      /* ignore */
    }
    setReady(true);
  }, [key]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  }, [key, value, ready]);

  return [value, setValue, ready] as const;
}

export function useToast() {
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const show = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 2600);
  }, []);
  return { toast, show };
}
