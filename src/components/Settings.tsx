"use client";

import { useEffect, useState } from "react";

interface Field {
  key: string;
  label: string;
  placeholder: string;
  hint?: string;
  secret?: boolean;
}

const DING: Field[] = [
  {
    key: "dingtalk_webhook",
    label: "Webhook 地址",
    placeholder: "https://oapi.dingtalk.com/robot/send?access_token=…",
    hint: "钉钉群 → 群设置 → 机器人 → 自定义 → 复制 Webhook",
    secret: true,
  },
  {
    key: "dingtalk_secret",
    label: "加签密钥（可选）",
    placeholder: "SEC…",
    hint: "安全设置选「加签」时必填；选「自定义关键词」则留空",
    secret: true,
  },
];

const MAIL: Field[] = [
  { key: "smtp_host", label: "SMTP 服务器", placeholder: "smtp.qq.com" },
  { key: "smtp_port", label: "端口", placeholder: "465" },
  { key: "smtp_user", label: "账号", placeholder: "you@qq.com" },
  { key: "smtp_pass", label: "授权码", placeholder: "邮箱设置里生成的授权码", secret: true },
  { key: "mail_to", label: "收件人", placeholder: "you@qq.com" },
  { key: "mail_from", label: "发件人（可选）", placeholder: "默认同账号" },
];

export default function Settings({ memberName }: { memberName: string }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [configured, setConfigured] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/settings", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) return;
        const next: Record<string, string> = {};
        const cfg: Record<string, boolean> = {};
        for (const [k, v] of Object.entries(
          data.settings as Record<string, { configured: boolean; value: string }>,
        )) {
          next[k] = v.value;
          cfg[k] = v.configured;
        }
        setValues(next);
        setConfigured(cfg);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ text: data.error ?? "保存失败", tone: "err" });
        return;
      }
      setMsg({ text: "已保存", tone: "ok" });
    } finally {
      setBusy(false);
    }
  }

  async function test(channel: "dingtalk" | "email") {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel }),
      });
      const data = await res.json();
      const o = data.outcome as { ok: boolean; detail: string };
      setMsg(
        o?.ok
          ? { text: `测试${channel === "email" ? "邮件" : "钉钉"}发送成功，去手机看看`, tone: "ok" }
          : { text: o?.detail ?? "测试失败", tone: "err" },
      );
    } finally {
      setBusy(false);
    }
  }

  function set(key: string, v: string) {
    setValues((s) => ({ ...s, [key]: v }));
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-5 sm:px-6">
      <header className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight">推送设置</h1>
        <p className="mt-1 text-sm text-ink-soft">
          配置一次就好。钉钉是主通道，邮件是兜底
        </p>
      </header>

      {msg && (
        <div
          className={`mb-4 rounded-xl px-3.5 py-2.5 text-sm ${
            msg.tone === "ok" ? "bg-leaf-soft text-leaf" : "bg-red-50 text-red-600"
          }`}
        >
          {msg.text}
        </div>
      )}

      <Card
        title="钉钉群机器人"
        emoji="📨"
        desc="推荐。个人微信没有官方接口，钉钉是最省事的手机通知方式"
        configured={configured.dingtalk_webhook}
        fields={DING}
        values={values}
        loading={loading}
        onChange={set}
        onTest={() => void test("dingtalk")}
        busy={busy}
      />

      <Card
        title="邮件兜底"
        emoji="✉️"
        desc="钉钉失败时自动发邮件；QQ 邮箱用「授权码」不是登录密码"
        configured={configured.smtp_host && configured.mail_to}
        fields={MAIL}
        values={values}
        loading={loading}
        onChange={set}
        onTest={() => void test("email")}
        busy={busy}
      />

      <button
        onClick={() => void save()}
        disabled={busy}
        className="mt-5 w-full rounded-xl bg-clay py-3 text-sm font-medium text-white transition active:scale-[0.99] disabled:opacity-40"
      >
        {busy ? "处理中…" : "保存全部配置"}
      </button>

      <section className="mt-8 rounded-2xl border border-line bg-paper/70 p-4">
        <h2 className="text-sm font-semibold">当前登录</h2>
        <p className="mt-1 text-xs text-ink-soft">
          {memberName} · 换人或退出登录会清掉本机登录状态
        </p>
        <button
          onClick={async () => {
            await fetch("/api/auth", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "logout" }),
            });
            location.reload();
          }}
          className="mt-3 rounded-xl border border-line px-4 py-2 text-xs text-ink-soft transition hover:bg-cream hover:text-ink"
        >
          退出登录
        </button>
      </section>

      <details className="mt-6 rounded-2xl border border-line bg-paper/60 p-4 text-xs leading-relaxed text-ink-soft">
        <summary className="cursor-pointer text-sm font-medium text-ink">
          怎么建钉钉机器人？
        </summary>
        <ol className="mt-3 list-decimal space-y-1.5 pl-4">
          <li>手机钉钉 → 通讯录 → 创建一个群（只有自己也能建，拉一个人再踢掉）</li>
          <li>群右上角「…」→ 群设置 → 智能群助手 → 添加机器人 → 自定义</li>
          <li>安全设置勾「加签」，把 SEC 开头的密钥抄下来</li>
          <li>把 Webhook 和密钥填到上面，点「测试钉钉」</li>
          <li>收到测试消息后，以后每次点「发送」，清单就直接推到这个群</li>
        </ol>
      </details>
    </div>
  );
}

function Card({
  title,
  emoji,
  desc,
  configured,
  fields,
  values,
  loading,
  onChange,
  onTest,
  busy,
}: {
  title: string;
  emoji: string;
  desc: string;
  configured?: boolean;
  fields: Field[];
  values: Record<string, string>;
  loading: boolean;
  onChange: (key: string, v: string) => void;
  onTest: () => void;
  busy: boolean;
}) {
  return (
    <section className="mb-4 rounded-2xl border border-line bg-paper p-4 shadow-[0_1px_12px_-8px_rgba(80,60,40,0.25)] sm:p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
            <span>{emoji}</span>
            {title}
          </h2>
          <p className="mt-0.5 text-xs text-ink-soft">{desc}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${
            configured ? "bg-leaf-soft text-leaf" : "bg-cream text-ink-soft/70"
          }`}
        >
          {configured ? "已配置" : "未配置"}
        </span>
      </div>

      <div className="space-y-3">
        {fields.map((f) => (
          <label key={f.key} className="block">
            <span className="mb-1 block text-xs font-medium text-ink-soft">{f.label}</span>
            <input
              value={loading ? "" : (values[f.key] ?? "")}
              onChange={(e) => onChange(f.key, e.target.value)}
              placeholder={f.placeholder}
              disabled={loading}
              className="w-full rounded-xl border border-line bg-cream/40 px-3.5 py-2.5 text-sm outline-none transition placeholder:text-ink-soft/40 focus:border-clay focus:bg-paper"
            />
            {f.hint && <span className="mt-1 block text-[11px] text-ink-soft/60">{f.hint}</span>}
          </label>
        ))}
      </div>

      <button
        onClick={onTest}
        disabled={busy || loading}
        className="mt-3 rounded-xl border border-line px-3.5 py-2 text-xs text-ink-soft transition hover:bg-cream hover:text-ink disabled:opacity-40"
      >
        测试{title.includes("钉钉") ? "钉钉" : "邮件"}
      </button>
    </section>
  );
}
