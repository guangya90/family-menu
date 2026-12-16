"use client";

import { useEffect, useState } from "react";

interface Field {
  key: string;
  label: string;
  placeholder: string;
  hint?: string;
  secret?: boolean;
}

type ChannelKey = "dingtalk" | "pushplus" | "serverchan" | "email";

interface ChannelCard {
  channel: ChannelKey;
  title: string;
  emoji: string;
  desc: string;
  badge?: string;
  fields: Field[];
}

const CARDS: ChannelCard[] = [
  {
    channel: "dingtalk",
    title: "钉钉群机器人",
    emoji: "📨",
    desc: "最省事。建一个只有自己的群，加个自定义机器人即可",
    fields: [
      {
        key: "dingtalk_webhook",
        label: "Webhook 地址",
        placeholder: "https://oapi.dingtalk.com/robot/send?access_token=…",
        hint: "钉钉群 → 群设置 → 智能群助手 → 添加机器人 → 自定义 → 复制 Webhook",
        secret: true,
      },
      {
        key: "dingtalk_secret",
        label: "加签密钥（可选）",
        placeholder: "SEC…",
        hint: "安全设置选「加签」时必填；选「自定义关键词」则留空",
        secret: true,
      },
    ],
  },
  {
    channel: "pushplus",
    title: "微信 · PushPlus",
    emoji: "💬",
    desc: "个人微信没有官方接口，这条路能把清单推到微信里",
    badge: "推荐",
    fields: [
      {
        key: "pushplus_token",
        label: "Token",
        placeholder: "32 位 token",
        hint: "pushplus.plus 微信扫码登录 → 一对一推送 → 复制 token。免费额度够家庭用",
        secret: true,
      },
    ],
  },
  {
    channel: "serverchan",
    title: "微信 · Server酱",
    emoji: "🔔",
    desc: "另一种推微信的老牌服务，和 PushPlus 二选一即可",
    fields: [
      {
        key: "serverchan_key",
        label: "SendKey",
        placeholder: "SCT…",
        hint: "sct.ftqq.com 微信扫码登录 → 复制 SendKey",
        secret: true,
      },
    ],
  },
  {
    channel: "email",
    title: "邮件兜底",
    emoji: "✉️",
    desc: "所有通道都失败时还能留个记录；QQ 邮箱用「授权码」不是登录密码",
    fields: [
      { key: "smtp_host", label: "SMTP 服务器", placeholder: "smtp.qq.com" },
      { key: "smtp_port", label: "端口", placeholder: "465" },
      { key: "smtp_user", label: "账号", placeholder: "you@qq.com" },
      { key: "smtp_pass", label: "授权码", placeholder: "邮箱设置里生成的授权码", secret: true },
      { key: "mail_to", label: "收件人", placeholder: "you@qq.com" },
      { key: "mail_from", label: "发件人（可选）", placeholder: "默认同账号" },
    ],
  },
];

export default function Settings({ memberName }: { memberName: string }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [ready, setReady] = useState<Record<string, boolean>>({});
  const [source, setSource] = useState<Record<string, string>>({});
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
        const src: Record<string, string> = {};
        for (const [k, v] of Object.entries(
          data.settings as Record<string, { value: string; source?: string }>,
        )) {
          next[k] = v.value;
          src[k] = v.source ?? "none";
        }
        const flags: Record<string, boolean> = {};
        for (const c of (data.channels ?? []) as Array<{ channel: string; ready: boolean }>) {
          flags[c.channel] = c.ready;
        }
        setValues(next);
        setReady(flags);
        setSource(src);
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
      // 重新拉一次，让"已配置"标记立刻反映最新状态
      const fresh = await fetch("/api/settings", { cache: "no-store" });
      const fd = await fresh.json();
      const flags: Record<string, boolean> = {};
      for (const c of (fd.channels ?? []) as Array<{ channel: string; ready: boolean }>) {
        flags[c.channel] = c.ready;
      }
      const src: Record<string, string> = {};
      const vals: Record<string, string> = {};
      for (const [k, v] of Object.entries(
        (fd.settings ?? {}) as Record<string, { value: string; source?: string }>,
      )) {
        src[k] = v.source ?? "none";
        vals[k] = v.value;
      }
      setReady(flags);
      setSource(src);
      setValues(vals);
    } finally {
      setBusy(false);
    }
  }

  async function test(channel: ChannelKey) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel }),
      });
      const data = await res.json();
      const o = data.outcome as { ok: boolean; detail: string } | undefined;
      const label = CARDS.find((c) => c.channel === channel)?.title ?? channel;
      setMsg(
        o?.ok
          ? { text: `${label} 测试发送成功，去手机看看`, tone: "ok" }
          : { text: o?.detail ?? "测试失败", tone: "err" },
      );
    } finally {
      setBusy(false);
    }
  }

  function set(key: string, v: string) {
    setValues((s) => ({ ...s, [key]: v }));
  }

  const activeCount = Object.values(ready).filter(Boolean).length;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-5 sm:px-6">
      <header className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight">推送设置</h1>
        <p className="mt-1 text-sm text-ink-soft">
          {activeCount > 0
            ? `已配置 ${activeCount} 个通道，点「发送」时会同时推到这些通道`
            : "配一个通道就能用。钉钉和微信挑一个，邮件留作兜底"}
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

      {CARDS.map((c) => (
        <Card
          key={c.channel}
          card={c}
          configured={ready[c.channel]}
          source={source[c.fields[0]?.key ?? ""] ?? "none"}
          values={values}
          loading={loading}
          onChange={set}
          onTest={() => void test(c.channel)}
          busy={busy}
        />
      ))}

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
          三个通道怎么选？
        </summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-4">
          <li>
            <b className="text-ink">只想手机上收到</b>：钉钉最稳，但要装钉钉；PushPlus
            直接进微信，但要关注它的公众号。
          </li>
          <li>
            <b className="text-ink">已经在用钉钉</b>：只配钉钉就够，微信那两个留空。
          </li>
          <li>
            <b className="text-ink">怕漏</b>：钉钉 + PushPlus 都配上，发送时同时推，谁成功算谁。
          </li>
          <li>邮件建议配上，它不会过期，出问题时能翻到历史清单。</li>
        </ul>
      </details>

      <details className="mt-3 rounded-2xl border border-line bg-paper/60 p-4 text-xs leading-relaxed text-ink-soft">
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
  card,
  configured,
  source,
  values,
  loading,
  onChange,
  onTest,
  busy,
}: {
  card: ChannelCard;
  configured?: boolean;
  source?: string;
  values: Record<string, string>;
  loading: boolean;
  onChange: (key: string, v: string) => void;
  onTest: () => void;
  busy: boolean;
}) {
  return (
    <section className="mb-4 rounded-2xl border border-line bg-paper p-4 shadow-[0_1px_12px_-8px_rgba(80,60,40,0.25)] sm:p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-1.5 text-[15px] font-semibold">
            <span>{card.emoji}</span>
            {card.title}
            {card.badge && (
              <span className="rounded-full bg-clay/10 px-1.5 py-0.5 text-[10px] font-normal text-clay">
                {card.badge}
              </span>
            )}
            {source === "env" && (
              <span className="rounded-full bg-leaf-soft px-1.5 py-0.5 text-[10px] font-normal text-leaf">
                默认
              </span>
            )}
          </h2>
          <p className="mt-0.5 text-xs text-ink-soft">{card.desc}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${
            configured ? "bg-leaf-soft text-leaf" : "bg-cream text-ink-soft/70"
          }`}
        >
          {configured ? "已配置" : "未配置"}
        </span>
      </div>

      {/*
        已配置时给一句明确的说明。原来只在 source === "env" 时提示，
        但默认值现在是写进数据库的（source === "db"），打开网页的人就看不到
        「发送会发到哪个群」这句话了，容易以为还要自己填。
      */}
      {configured && (
        <p className="mb-3 rounded-xl bg-leaf-soft/60 px-3 py-2 text-[11px] leading-relaxed text-leaf">
          {source === "env"
            ? "已内置默认配置，打开网页的人点「发送」会直接发到这个群，不用再填。"
            : "当前配置已保存，打开网页的人点「发送」会直接发到这里，不用再填。"}
          想换目标就在下面覆盖，填完保存即生效。
        </p>
      )}

      <div className="space-y-3">
        {card.fields.map((f) => (
          <label key={f.key} className="block">
            <span className="mb-1 block text-xs font-medium text-ink-soft">{f.label}</span>
            <input
              value={loading ? "" : (values[f.key] ?? "")}
              onChange={(e) => onChange(f.key, e.target.value)}
              placeholder={f.placeholder}
              disabled={loading}
              autoComplete="off"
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
        测试{card.title.replace(/（.*?）/g, "")}
      </button>
    </section>
  );
}
