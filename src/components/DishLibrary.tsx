"use client";

import { useState } from "react";
import type { Category, Dish, Kind } from "@/lib/types";
import { CAT_ICON, CAT_LABEL, KIND_LABEL } from "@/lib/client";

const CATS: Category[] = ["breakfast", "lunch", "dinner"];

export default function DishLibrary({
  dishes,
  onReload,
  notify,
}: {
  dishes: Dish[];
  onReload: () => Promise<void>;
  notify: (text: string, tone?: "ok" | "err") => void;
}) {
  const [cat, setCat] = useState<Category>("breakfast");
  const [kind, setKind] = useState<Kind>("dish");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState("");
  const [editing, setEditing] = useState<Dish | null>(null);
  const [busy, setBusy] = useState(false);

  const list = dishes
    .filter((d) => d.category === cat && d.kind === kind)
    .filter((d) => (q.trim() ? d.name.includes(q.trim()) : true));

  const total = dishes.filter((d) => d.category === cat && d.kind === kind).length;

  async function add() {
    const name = adding.trim();
    if (!name) return;
    setBusy(true);
    try {
      const res = await fetch("/api/dishes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, category: cat, kind }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "添加失败", "err");
        return;
      }
      setAdding("");
      await onReload();
      notify(data.revived ? `已恢复「${name}」` : `已添加「${name}」`);
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(dish: Dish, patch: Partial<Dish>) {
    setBusy(true);
    try {
      const res = await fetch(`/api/dishes/${dish.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "保存失败", "err");
        return false;
      }
      await onReload();
      notify("已保存");
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function remove(dish: Dish) {
    if (!confirm(`删除「${dish.name}」？已点过这道菜的日期也会一起移除。`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/dishes/${dish.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "删除失败", "err");
        return;
      }
      await onReload();
      notify(`已删除「${dish.name}」`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-5 sm:px-6">
      <header className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight">菜品库</h1>
        <p className="mt-1 text-sm text-ink-soft">
          这里的菜就是点菜时可选的池子，家里常做的都放进来
        </p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl border border-line bg-paper p-1">
          {CATS.map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              className={`rounded-lg px-3 py-1.5 text-sm transition ${
                cat === c ? "bg-clay text-white" : "text-ink-soft hover:text-ink"
              }`}
            >
              {CAT_LABEL[c]}
            </button>
          ))}
        </div>
        <div className="flex rounded-xl border border-line bg-paper p-1">
          {(["dish", "dessert"] as Kind[]).map((k) => (
            <button
              key={k}
              onClick={() => setKind(k)}
              className={`rounded-lg px-3 py-1.5 text-sm transition ${
                kind === k ? "bg-leaf text-white" : "text-ink-soft hover:text-ink"
              }`}
            >
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs text-ink-soft/70">{total} 道</span>
      </div>

      <div className="mb-3 flex gap-2">
        <input
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void add();
          }}
          placeholder={`加一道${CAT_LABEL[cat]}${KIND_LABEL[kind]}…`}
          maxLength={30}
          className="flex-1 rounded-xl border border-line bg-paper px-4 py-2.5 text-sm outline-none transition focus:border-clay focus:ring-2 focus:ring-clay/15"
        />
        <button
          onClick={() => void add()}
          disabled={busy || !adding.trim()}
          className="shrink-0 rounded-xl bg-clay px-5 py-2.5 text-sm font-medium text-white transition active:scale-[0.98] disabled:opacity-40"
        >
          添加
        </button>
      </div>

      {total > 6 && (
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜索…"
          className="mb-3 w-full rounded-xl border border-line bg-cream/50 px-4 py-2 text-sm outline-none transition focus:border-clay focus:bg-paper"
        />
      )}

      {list.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line py-12 text-center text-sm text-ink-soft/60">
          {q ? "没有匹配的菜" : `还没有${CAT_LABEL[cat]}${KIND_LABEL[kind]}，上面加一道`}
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-paper">
          {list.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-4 py-3">
              <span className="text-sm">{CAT_ICON[d.category]}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px]">{d.name}</div>
                {d.note && (
                  <div className="truncate text-xs text-ink-soft/70">{d.note}</div>
                )}
              </div>
              <button
                onClick={() => setEditing(d)}
                className="shrink-0 rounded-lg px-2.5 py-1 text-xs text-ink-soft transition hover:bg-cream hover:text-ink"
              >
                编辑
              </button>
              <button
                onClick={() => void remove(d)}
                className="shrink-0 rounded-lg px-2.5 py-1 text-xs text-ink-soft/60 transition hover:bg-red-50 hover:text-red-500"
              >
                删除
              </button>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <EditDialog
          dish={editing}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSave={async (patch) => {
            const ok = await saveEdit(editing, patch);
            if (ok) setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function EditDialog({
  dish,
  busy,
  onCancel,
  onSave,
}: {
  dish: Dish;
  busy: boolean;
  onCancel: () => void;
  onSave: (patch: Partial<Dish>) => Promise<void>;
}) {
  const [name, setName] = useState(dish.name);
  const [note, setNote] = useState(dish.note);
  const [category, setCategory] = useState<Category>(dish.category);
  const [kind, setKind] = useState<Kind>(dish.kind);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-ink/25 backdrop-blur-[2px]" onClick={onCancel} aria-hidden />
      <div className="animate-sheet relative w-full max-w-sm rounded-t-3xl bg-paper p-5 shadow-2xl sm:rounded-3xl">
        <h3 className="mb-4 text-[15px] font-semibold">编辑菜品</h3>
        <div className="space-y-3">
          <Field label="菜名">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={30}
              className="w-full rounded-xl border border-line bg-cream/40 px-3.5 py-2.5 text-sm outline-none focus:border-clay focus:bg-paper"
            />
          </Field>
          <Field label="备注">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如：微辣 / 需提前解冻"
              maxLength={60}
              className="w-full rounded-xl border border-line bg-cream/40 px-3.5 py-2.5 text-sm outline-none focus:border-clay focus:bg-paper"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="餐次">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Category)}
                className="w-full rounded-xl border border-line bg-cream/40 px-3 py-2.5 text-sm outline-none focus:border-clay focus:bg-paper"
              >
                {CATS.map((c) => (
                  <option key={c} value={c}>
                    {CAT_LABEL[c]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="品类">
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as Kind)}
                className="w-full rounded-xl border border-line bg-cream/40 px-3 py-2.5 text-sm outline-none focus:border-clay focus:bg-paper"
              >
                <option value="dish">菜品</option>
                <option value="dessert">甜点</option>
              </select>
            </Field>
          </div>
        </div>
        <div className="mt-5 flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 rounded-xl border border-line py-2.5 text-sm text-ink-soft transition hover:bg-cream"
          >
            取消
          </button>
          <button
            disabled={busy || !name.trim()}
            onClick={() => void onSave({ name: name.trim(), note: note.trim(), category, kind })}
            className="flex-1 rounded-xl bg-clay py-2.5 text-sm font-medium text-white transition active:scale-[0.98] disabled:opacity-40"
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-ink-soft">{label}</span>
      {children}
    </label>
  );
}
