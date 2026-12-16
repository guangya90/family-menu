"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Category, Dish } from "@/lib/types";
import {
  CAT_LABEL,
  countSelected,
  planSignature,
  useDayPlan,
  useMonthMarks,
  useToast,
  type DayPlans,
  type MealState,
} from "@/lib/client";
import { addDays, monthOf, prettyDate, relativeLabel, todayISO, weekOf, weekdayLabel } from "@/lib/date";
import MealCard from "./MealCard";
import DishPickerSheet from "./DishPickerSheet";
import MonthPicker from "./MonthPicker";

const CATS: Category[] = ["breakfast", "lunch", "dinner"];

/** 推送通道的展示名，和 lib/push.ts 的 Channel 对应 */
const CHANNEL_NAME: Record<string, string> = {
  dingtalk: "钉钉",
  pushplus: "微信(PushPlus)",
  serverchan: "微信(Server酱)",
  email: "邮件",
};

export default function Planner({
  dishes,
  memberName,
}: {
  dishes: Dish[];
  memberName: string;
}) {
  const [date, setDate] = useState(todayISO());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickingCat, setPickingCat] = useState<Category>("breakfast");
  const [calOpen, setCalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [preview, setPreview] = useState("");
  const [sendResult, setSendResult] = useState<
    { channel: string; ok: boolean; detail: string }[] | null
  >(null);

  const { plans, setPlans, loading, reload } = useDayPlan(date);
  const { marked } = useMonthMarks(monthOf(date));
  const { toast, show } = useToast();

  // baseline = 服务端已保存的那份快照。只在「加载完成」时重置，
  // 不能跟着 plans 一起变，否则 dirty 永远是 false。
  const [baseline, setBaseline] = useState("");
  const plansRef = useRef(plans);
  plansRef.current = plans;
  useEffect(() => {
    if (!loading) setBaseline(planSignature(plansRef.current));
  }, [loading, date]);

  const dirty = planSignature(plans) !== baseline;
  const total = countSelected(plans);
  const week = useMemo(() => weekOf(date), [date]);

  const setMeal = useCallback(
    (cat: Category, next: MealState) => {
      setPlans((p) => {
        const copy = { ...p };
        if (next.dishIds.length === 0 && !next.note.trim()) delete copy[cat];
        else copy[cat] = next;
        return copy;
      });
    },
    [setPlans],
  );

  async function save(silent = false) {
    setBusy(true);
    try {
      const payload: Record<string, { dishIds: number[]; note: string }> = {};
      for (const cat of CATS) {
        const p = plans[cat];
        if (p && (p.dishIds.length > 0 || p.note.trim())) {
          payload[cat] = { dishIds: p.dishIds, note: p.note };
        }
      }
      const res = await fetch("/api/plans", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, plans: payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        show(data.error ?? "保存失败", "err");
        return false;
      }
      setBaseline(planSignature(plans));
      if (!silent) show("已保存");
      return true;
    } catch {
      show("网络出错，再试一次", "err");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function openSend() {
    if (total === 0) {
      show("先选几道菜再发送", "err");
      return;
    }
    // 先静默保存，保证发出去的是当前界面上的内容
    const ok = await save(true);
    if (!ok) return;
    setSendResult(null);
    setPreview("");
    setSendOpen(true);
  }

  async function doSend(scope: "me" | "family") {
    setBusy(true);
    try {
      const res = await fetch("/api/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, scope }),
      });
      const data = await res.json();
      if (!res.ok && !data.outcomes) {
        show(data.error ?? "发送失败", "err");
        return;
      }
      setPreview(data.preview ?? "");
      setSendResult(data.outcomes ?? []);
      if (data.ok) show("已发送到钉钉");
      else show("发送失败，看下方原因", "err");
    } catch {
      show("网络出错，再试一次", "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-40 pt-4 sm:px-6 sm:pb-28 lg:max-w-5xl">
      {/* 顶部：日期 + 日历入口 */}
      <header className="mb-3">
        <div className="flex items-end justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
                {relativeLabel(date) ?? prettyDate(date)}
              </h1>
              <span className="rounded-full bg-paper px-2 py-0.5 text-[11px] text-ink-soft ring-1 ring-line">
                {memberName}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-soft">
              {relativeLabel(date) ? prettyDate(date) : weekdayLabel(date)} · 选好点发送
            </p>
          </div>
          <button
            onClick={() => setCalOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink-soft transition hover:border-clay/40 hover:text-clay active:scale-95"
          >
            📅 日历
          </button>
        </div>
      </header>

      {/* 一周横向条 */}
      <div className="scrollbar-thin -mx-1 mb-5 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {week.map((iso) => {
          const on = iso === date;
          const isToday = iso === todayISO();
          const has = marked.has(iso);
          return (
            <button
              key={iso}
              onClick={() => setDate(iso)}
              className={`relative flex min-w-[46px] flex-1 flex-col items-center gap-0.5 rounded-xl border py-2 transition active:scale-95 ${
                on
                  ? "border-clay bg-clay text-white shadow-sm"
                  : "border-line bg-paper/70 text-ink hover:border-clay/30"
              }`}
            >
              <span className={`text-[10px] ${on ? "text-white/70" : "text-ink-soft/60"}`}>
                {weekdayLabel(iso)}
              </span>
              <span className="text-[15px] font-medium">{Number(iso.slice(8))}</span>
              {has && (
                <span
                  className={`absolute bottom-1 h-1 w-1 rounded-full ${on ? "bg-white" : "bg-leaf"}`}
                />
              )}
              {isToday && !on && (
                <span className="absolute inset-x-2 top-0 h-0.5 rounded-full bg-clay/40" />
              )}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-paper/60" />
          ))}
        </div>
      ) : (
        <div className="animate-rise grid gap-3 lg:grid-cols-3">
          {CATS.map((cat) => (
            <MealCard
              key={cat}
              category={cat}
              meal={plans[cat]}
              dishes={dishes}
              onOpenPicker={() => {
                setPickingCat(cat);
                setPickerOpen(true);
              }}
              onChange={(next) => setMeal(cat, next)}
            />
          ))}
        </div>
      )}

      {/* 底部操作条（坐在导航之上） */}
      <div className="fixed inset-x-0 bottom-[57px] z-30 border-t border-line bg-cream/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-2 px-4 py-3 sm:px-6 lg:max-w-5xl">
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs text-ink-soft">
              {total > 0 ? `已选 ${total} 道` : "还没选菜"}
              {dirty && <span className="ml-1.5 text-clay">· 未保存</span>}
            </div>
            <button
              onClick={() => void reload()}
              className="mt-0.5 text-[11px] text-ink-soft/60 underline-offset-2 hover:underline"
            >
              刷新
            </button>
          </div>
          <button
            onClick={() => void save()}
            disabled={busy || !dirty}
            className="rounded-xl border border-line bg-paper px-4 py-2.5 text-sm text-ink transition active:scale-[0.98] disabled:opacity-40"
          >
            保存
          </button>
          <button
            onClick={() => void openSend()}
            disabled={busy || total === 0}
            className="rounded-xl bg-clay px-5 py-2.5 text-sm font-medium text-white shadow-sm transition active:scale-[0.98] disabled:opacity-40"
          >
            发送
          </button>
        </div>
      </div>

      <DishPickerSheet
        open={pickerOpen}
        category={pickingCat}
        title={CAT_LABEL[pickingCat]}
        dishes={dishes}
        selected={plans[pickingCat]?.dishIds ?? []}
        onClose={() => setPickerOpen(false)}
        onConfirm={(ids) =>
          setMeal(pickingCat, { dishIds: ids, note: plans[pickingCat]?.note ?? "" })
        }
      />

      <MonthPicker
        open={calOpen}
        value={date}
        marked={marked}
        onClose={() => setCalOpen(false)}
        onPick={(iso) => setDate(iso)}
      />

      {sendOpen && (
        <SendDialog
          date={date}
          busy={busy}
          preview={preview}
          result={sendResult}
          onClose={() => setSendOpen(false)}
          onSend={(scope) => void doSend(scope)}
        />
      )}

      {toast && (
        <div
          className={`fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-full px-4 py-2 text-sm shadow-lg ${
            toast.tone === "ok" ? "bg-ink text-white" : "bg-red-500 text-white"
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

function SendDialog({
  date,
  busy,
  preview,
  result,
  onClose,
  onSend,
}: {
  date: string;
  busy: boolean;
  preview: string;
  result: { channel: string; ok: boolean; detail: string }[] | null;
  onClose: () => void;
  onSend: (scope: "me" | "family") => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-ink/25 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div className="animate-sheet relative flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-3xl bg-paper p-5 shadow-2xl sm:rounded-3xl">
        <h3 className="text-[15px] font-semibold">发送点菜清单</h3>
        <p className="mt-1 text-xs text-ink-soft">
          {prettyDate(date)} · 通过钉钉群机器人推到你手机，失败会自动走邮件
        </p>

        {!result ? (
          <>
            <div className="mt-4 space-y-2.5">
              <button
                onClick={() => onSend("me")}
                disabled={busy}
                className="w-full rounded-xl bg-clay py-3 text-sm font-medium text-white transition active:scale-[0.99] disabled:opacity-50"
              >
                发送我这一天选的
              </button>
              <button
                onClick={() => onSend("family")}
                disabled={busy}
                className="w-full rounded-xl border border-line py-3 text-sm text-ink transition hover:bg-cream disabled:opacity-50"
              >
                发送全家人这一天的汇总
              </button>
            </div>
            <button
              onClick={onClose}
              className="mt-3 w-full py-2 text-xs text-ink-soft/70 transition hover:text-ink"
            >
              取消
            </button>
          </>
        ) : (
          <>
            <div className="mt-3 space-y-1.5">
              {result.map((r) => (
                <div
                  key={r.channel}
                  className={`rounded-xl px-3 py-2 text-xs ${
                    r.ok ? "bg-leaf-soft text-leaf" : "bg-red-50 text-red-600"
                  }`}
                >
                  <span className="font-medium">
                    {CHANNEL_NAME[r.channel] ?? r.channel}：
                  </span>
                  {r.ok ? "发送成功" : r.detail}
                </div>
              ))}
            </div>
            {preview && (
              <pre className="scrollbar-thin mt-3 max-h-52 overflow-auto whitespace-pre-wrap rounded-xl bg-cream/70 p-3 text-[11px] leading-relaxed text-ink-soft">
                {preview.replace(/\*\*/g, "")}
              </pre>
            )}
            <button
              onClick={onClose}
              className="mt-4 w-full rounded-xl bg-ink py-3 text-sm font-medium text-white transition active:scale-[0.99]"
            >
              完成
            </button>
          </>
        )}
      </div>
    </div>
  );
}
