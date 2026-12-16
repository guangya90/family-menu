"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function Login({ members }: { members: string[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">(
    members.length > 0 ? "login" : "register",
  );
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: mode, name, pin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error ?? "出错了");
        return;
      }
      router.refresh();
    } catch {
      setErr("网络出错了，再试一次");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="animate-rise w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mb-3 text-5xl">🍲</div>
          <h1 className="text-2xl font-semibold tracking-tight">今天吃什么</h1>
          <p className="mt-1.5 text-sm text-ink-soft">
            {mode === "login" ? "选一个名字，输入你的 4 位 PIN" : "新建一个家庭成员"}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-paper/90 p-6 shadow-[0_2px_20px_-8px_rgba(80,60,40,0.18)] backdrop-blur">
          <div className="mb-5 flex rounded-xl bg-cream p-1">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setErr("");
                }}
                className={`flex-1 rounded-lg py-2 text-sm font-medium transition ${
                  mode === m
                    ? "bg-paper text-ink shadow-sm"
                    : "text-ink-soft hover:text-ink"
                }`}
              >
                {m === "login" ? "登录" : "新建成员"}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-4">
            {mode === "login" && members.length > 0 ? (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-soft">
                  选择成员
                </label>
                <div className="flex flex-wrap gap-2">
                  {members.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setName(m)}
                      className={`rounded-full border px-3.5 py-1.5 text-sm transition ${
                        name === m
                          ? "border-clay bg-clay-soft text-clay font-medium"
                          : "border-line bg-paper text-ink-soft hover:border-clay/40"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-soft">
                  你的名字
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：妈妈"
                  maxLength={20}
                  className="w-full rounded-xl border border-line bg-paper px-4 py-2.5 text-[15px] outline-none transition focus:border-clay focus:ring-2 focus:ring-clay/15"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-soft">
                4 位 PIN
              </label>
              <input
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                inputMode="numeric"
                autoComplete="off"
                placeholder="0000"
                className="w-full rounded-xl border border-line bg-paper px-4 py-2.5 text-center text-xl tracking-[0.5em] outline-none transition focus:border-clay focus:ring-2 focus:ring-clay/15"
              />
            </div>

            {err && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{err}</p>
            )}

            <button
              type="submit"
              disabled={busy || !name || pin.length !== 4}
              className="w-full rounded-xl bg-clay py-3 text-[15px] font-medium text-white transition active:scale-[0.985] disabled:opacity-40"
            >
              {busy ? "稍等…" : mode === "login" ? "进入" : "创建并进入"}
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-xs leading-relaxed text-ink-soft/80">
          同一台设备的登录状态会保持半年
          <br />
          忘记 PIN 的话，换一个名字新建也行
        </p>
      </div>
    </main>
  );
}
