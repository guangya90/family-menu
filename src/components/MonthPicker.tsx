"use client";

import { useEffect, useState } from "react";
import { addMonths, dayNum, monthMatrix, monthOf, todayISO } from "@/lib/date";

const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

export default function MonthPicker({
  open,
  value,
  marked,
  onClose,
  onPick,
}: {
  open: boolean;
  value: string;
  /** 有安排的日期，用于打点 */
  marked: Set<string>;
  onClose: () => void;
  onPick: (iso: string) => void;
}) {
  const [month, setMonth] = useState(monthOf(value));

  useEffect(() => {
    if (open) setMonth(monthOf(value));
  }, [open, value]);

  if (!open) return null;

  const cells = monthMatrix(month);
  const today = todayISO();

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className="absolute inset-0 bg-ink/25 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden
      />
      <div className="animate-sheet relative w-full max-w-md rounded-t-3xl bg-paper p-5 shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <button
            onClick={() => setMonth(addMonths(month, -1))}
            className="flex h-9 w-9 items-center justify-center rounded-full text-ink-soft transition hover:bg-cream active:scale-95"
            aria-label="上个月"
          >
            ‹
          </button>
          <div className="text-[15px] font-semibold">
            {Number(month.slice(0, 4))} 年 {Number(month.slice(5, 7))} 月
          </div>
          <button
            onClick={() => setMonth(addMonths(month, 1))}
            className="flex h-9 w-9 items-center justify-center rounded-full text-ink-soft transition hover:bg-cream active:scale-95"
            aria-label="下个月"
          >
            ›
          </button>
        </div>

        <div className="mb-1 grid grid-cols-7 text-center text-[11px] text-ink-soft/70">
          {WEEK.map((w) => (
            <div key={w} className="py-1">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-y-1">
          {cells.map((iso) => {
            const inMonth = monthOf(iso) === month;
            const selected = iso === value;
            const isToday = iso === today;
            return (
              <button
                key={iso}
                onClick={() => {
                  onPick(iso);
                  onClose();
                }}
                className="relative flex h-10 flex-col items-center justify-center"
              >
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-sm transition ${
                    selected
                      ? "bg-clay font-semibold text-white"
                      : inMonth
                        ? "text-ink hover:bg-cream"
                        : "text-ink-soft/30"
                  } ${isToday && !selected ? "ring-1 ring-clay/40" : ""}`}
                >
                  {dayNum(iso)}
                </span>
                {marked.has(iso) && (
                  <span
                    className={`absolute bottom-0.5 h-1 w-1 rounded-full ${
                      selected ? "bg-white" : "bg-leaf"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        <button
          onClick={() => {
            onPick(today);
            onClose();
          }}
          className="mt-4 w-full rounded-xl border border-line py-2.5 text-sm text-ink-soft transition hover:bg-cream"
        >
          回到今天
        </button>
      </div>
    </div>
  );
}
