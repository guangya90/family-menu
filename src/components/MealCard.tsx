"use client";

import type { Category, Dish } from "@/lib/types";
import { COURSE_ICON, CAT_ICON, CAT_LABEL, groupByCourse, type MealState } from "@/lib/client";

export default function MealCard({
  category,
  meal,
  dishes,
  onOpenPicker,
  onChange,
}: {
  category: Category;
  meal: MealState | undefined;
  dishes: Dish[];
  onOpenPicker: () => void;
  onChange: (next: MealState) => void;
}) {
  const ids = meal?.dishIds ?? [];
  const note = meal?.note ?? "";
  const byId = new Map(dishes.map((d) => [d.id, d]));
  const chosen = ids.map((id) => byId.get(id)).filter((d): d is Dish => !!d);
  const dishRows = groupByCourse(chosen.filter((d) => d.kind === "dish"));
  const dessertNames = chosen.filter((d) => d.kind === "dessert");

  function remove(id: number) {
    onChange({ dishIds: ids.filter((x) => x !== id), note });
  }

  const empty = chosen.length === 0 && !note;

  return (
    <section
      className={`flex h-full flex-col rounded-2xl border bg-paper/85 p-4 shadow-[0_1px_12px_-8px_rgba(80,60,40,0.25)] backdrop-blur transition sm:p-5 ${
        empty ? "border-line" : "border-clay/25"
      }`}
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg leading-none">{CAT_ICON[category]}</span>
          <h2 className="text-[15px] font-semibold">{CAT_LABEL[category]}</h2>
          {chosen.length > 0 && (
            <span className="rounded-full bg-clay-soft px-2 py-0.5 text-[11px] font-medium text-clay">
              {chosen.length} 道
            </span>
          )}
        </div>
        <button
          onClick={onOpenPicker}
          className="rounded-full border border-line px-3 py-1.5 text-xs text-ink-soft transition hover:border-clay/40 hover:bg-clay-soft/40 hover:text-clay active:scale-95"
        >
          {chosen.length > 0 ? "修改" : "+ 添加"}
        </button>
      </div>

      {empty ? (
        <button
          onClick={onOpenPicker}
          className="w-full flex-1 rounded-xl border border-dashed border-line py-6 text-sm text-ink-soft/60 transition hover:border-clay/30 hover:text-clay/70 lg:min-h-[104px]"
        >
          还没选{ CAT_LABEL[category] }，点这里挑菜
        </button>
      ) : (
        <div className="flex-1 space-y-2">
          {dishRows.map((b) => (
            <Row
              key={b.course || "loose"}
              label={b.label}
              icon={b.icon}
              items={b.dishes}
              onRemove={remove}
            />
          ))}
          {dessertNames.length > 0 && (
            <Row label="甜点" icon="🍮" items={dessertNames} onRemove={remove} tone="leaf" />
          )}
        </div>
      )}

      <input
        value={note}
        onChange={(e) => onChange({ dishIds: ids, note: e.target.value })}
        placeholder="备注（可选）：少放辣 / 多煮点…"
        maxLength={200}
        className="mt-3 w-full rounded-lg border border-transparent bg-cream/50 px-3 py-2 text-[13px] outline-none transition placeholder:text-ink-soft/40 focus:border-line focus:bg-paper"
      />
    </section>
  );
}

function Row({
  label,
  icon,
  items,
  onRemove,
  tone = "clay",
}: {
  label: string;
  icon: string;
  items: Dish[];
  onRemove: (id: number) => void;
  tone?: "clay" | "leaf";
}) {
  const color =
    tone === "leaf"
      ? "bg-leaf-soft text-leaf border-leaf/20"
      : "bg-clay-soft text-clay border-clay/20";
  return (
    <div className="flex items-start gap-2">
      <span className="mt-1 w-12 shrink-0 text-[11px] leading-5 text-ink-soft/60">
        {icon} {label}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {items.map((d) => (
          <span
            key={d.id}
            className={`group inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[13px] ${color}`}
          >
            {d.name}
            <button
              onClick={() => onRemove(d.id)}
              className="flex h-4 w-4 items-center justify-center rounded-full text-[10px] opacity-50 transition hover:bg-white/60 hover:opacity-100"
              aria-label={`移除 ${d.name}`}
            >
              ✕
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
