"use client";

import { useState } from "react";
import Planner from "./Planner";
import DishLibrary from "./DishLibrary";
import Settings from "./Settings";
import type { Dish } from "@/lib/types";
import { useDishes, useToast } from "@/lib/client";

type Tab = "plan" | "library" | "settings";

export default function AppShell({
  dishes: initial,
  memberName,
}: {
  dishes: Dish[];
  memberName: string;
}) {
  const [tab, setTab] = useState<Tab>("plan");
  const { dishes, reload } = useDishes();
  const { toast, show } = useToast();

  const list = dishes.length > 0 ? dishes : initial;

  return (
    <div className="min-h-dvh">
      {tab === "plan" && <Planner dishes={list} memberName={memberName} />}
      {tab === "library" && (
        <DishLibrary dishes={list} onReload={reload} notify={show} />
      )}
      {tab === "settings" && <Settings memberName={memberName} />}

      {/* 底部导航 */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-3xl lg:max-w-5xl">
          {(
            [
              ["plan", "点菜", "🍽️"],
              ["library", "菜品库", "📚"],
              ["settings", "设置", "⚙️"],
            ] as [Tab, string, string][]
          ).map(([key, label, icon]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] transition ${
                tab === key ? "text-clay" : "text-ink-soft/70"
              }`}
            >
              <span className="text-lg leading-none">{icon}</span>
              <span className={tab === key ? "font-medium" : ""}>{label}</span>
            </button>
          ))}
        </div>
      </nav>

      {toast && tab !== "plan" && (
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
