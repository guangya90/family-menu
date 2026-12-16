"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Category, Dish } from "@/lib/types";
import { groupByCourse } from "@/lib/client";

/**
 * 某一餐的选菜抽屉：菜品按二级分类分段（主食/素菜/荤菜/汤品）+ 甜点，
 * 全部可多选，支持搜索，确定后回传。
 */
export default function DishPickerSheet({
  open,
  category,
  title,
  dishes,
  selected,
  onClose,
  onConfirm,
}: {
  open: boolean;
  category: Category;
  title: string;
  dishes: Dish[];
  selected: number[];
  onClose: () => void;
  onConfirm: (ids: number[]) => void;
}) {
  const [picked, setPicked] = useState<number[]>(selected);
  const [q, setQ] = useState("");

  // selected 是父组件每次渲染都新建的数组（plans[cat]?.dishIds ?? []），
  // 直接放进依赖里会让「父组件因为任何原因重渲染」都把已勾选的清空——
  // 表现就是挑了几道菜，过一秒全没了。所以只在「打开 / 换餐次」时同步一次。
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  useEffect(() => {
    if (open) {
      setPicked(selectedRef.current);
      setQ("");
    }
  }, [open, category]);

  const pool = useMemo(
    () => dishes.filter((d) => d.category === category),
    [dishes, category],
  );

  const filtered = useMemo(() => {
    const k = q.trim();
    if (!k) return pool;
    return pool.filter((d) => d.name.includes(k) || d.note.includes(k));
  }, [pool, q]);

  const dishList = filtered.filter((d) => d.kind === "dish");
  const dessertList = filtered.filter((d) => d.kind === "dessert");
  const courseBuckets = useMemo(() => groupByCourse(dishList), [dishList]);

  function toggle(id: number) {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  function pickAll(ids: number[]) {
    setPicked((p) => Array.from(new Set([...p, ...ids])));
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-ink/25 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div className="animate-sheet relative flex max-h-[86dvh] w-full max-w-lg flex-col rounded-t-3xl bg-paper shadow-2xl sm:max-h-[80dvh] sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <div className="text-[15px] font-semibold">选{title}</div>
            <div className="mt-0.5 text-xs text-ink-soft">
              可多选，按主食 / 素菜 / 荤菜 / 汤品 / 甜点分开挑
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-soft transition hover:bg-cream"
            aria-label="关闭"
          >
            ✕
          </button>
        </div>

        <div className="px-5 pt-3">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜菜名…"
            className="w-full rounded-xl border border-line bg-cream/60 px-3.5 py-2 text-sm outline-none transition focus:border-clay focus:bg-paper focus:ring-2 focus:ring-clay/15"
          />
        </div>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 pb-4 pt-4">
          {courseBuckets.map((b) => (
            <Section
              key={b.course || "loose"}
              label={b.label}
              emoji={b.icon}
              items={b.dishes}
              picked={picked}
              onToggle={toggle}
              onPickAll={pickAll}
            />
          ))}

          {dishList.length === 0 && (
            <div className="mb-5">
              <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-xs text-ink-soft/70">
                这一餐还没有菜品，去「菜品库」里加几道
              </p>
            </div>
          )}

          <Section
            label="甜点"
            emoji="🍮"
            items={dessertList}
            picked={picked}
            onToggle={toggle}
            onPickAll={pickAll}
          />
        </div>

        <div className="flex items-center gap-3 border-t border-line px-5 py-4">
          <div className="flex-1 text-sm text-ink-soft">
            已选 <span className="font-semibold text-clay">{picked.length}</span> 道
          </div>
          <button
            onClick={onClose}
            className="rounded-xl border border-line px-4 py-2.5 text-sm text-ink-soft transition hover:bg-cream"
          >
            取消
          </button>
          <button
            onClick={() => {
              onConfirm(picked);
              onClose();
            }}
            className="rounded-xl bg-clay px-5 py-2.5 text-sm font-medium text-white transition active:scale-[0.98]"
          >
            确定
          </button>
        </div>
      </div>
    </div>
  );
}

function Section({
  label,
  emoji,
  items,
  picked,
  onToggle,
  onPickAll,
}: {
  label: string;
  emoji: string;
  items: Dish[];
  picked: number[];
  onToggle: (id: number) => void;
  onPickAll: (ids: number[]) => void;
}) {
  if (items.length === 0) {
    return (
      <div className="mb-5">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-ink-soft">
          <span>{emoji}</span>
          <span>{label}</span>
        </div>
        <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-xs text-ink-soft/70">
          还没有{label}，去「菜品库」里加几道
        </p>
      </div>
    );
  }

  const allPicked = items.every((d) => picked.includes(d.id));

  return (
    <div className="mb-5">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-medium text-ink-soft">
          <span>{emoji}</span>
          <span>{label}</span>
          <span className="text-ink-soft/50">· {items.length}</span>
        </div>
        <button
          onClick={() => onPickAll(items.map((d) => d.id))}
          className="text-[11px] text-clay/80 transition hover:text-clay"
        >
          {allPicked ? "已全选" : "全选"}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {items.map((d) => {
          const on = picked.includes(d.id);
          return (
            <button
              key={d.id}
              onClick={() => onToggle(d.id)}
              className={`rounded-full border px-3.5 py-2 text-sm transition active:scale-95 ${
                on
                  ? "border-clay bg-clay text-white shadow-sm"
                  : "border-line bg-paper text-ink hover:border-clay/40 hover:bg-clay-soft/40"
              }`}
            >
              {d.name}
              {d.note && (
                <span className={on ? "ml-1 text-white/60" : "ml-1 text-ink-soft/50"}>
                  ·
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
