// 验证新增的微信推送通道：配置读写、未配置时的报错、通道就绪状态
const BASE = process.env.BASE ?? "http://127.0.0.1:3100";
let cookie = "";
let pass = 0;
let fail = 0;

function check(name, cond, extra = "") {
  if (cond) {
    pass++;
    console.log(`PASS  ${name}${extra ? "  → " + extra : ""}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}${extra ? "  → " + extra : ""}`);
  }
}

async function call(path, opts = {}) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
      ...(opts.headers ?? {}),
    },
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  for (const c of setCookie) {
    const m = c.match(/fm_session=[^;]+/);
    if (m) cookie = m[0];
  }
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

const NAME = "微信通道测试";

// 登录（存在就登录，不存在就注册）
let r = await call("/api/auth", {
  method: "POST",
  body: JSON.stringify({ action: "register", name: NAME, pin: "8888" }),
});
if (r.status !== 200) {
  r = await call("/api/auth", {
    method: "POST",
    body: JSON.stringify({ action: "login", name: NAME, pin: "8888" }),
  });
}
check("登录成功", r.status === 200, r.data?.error ?? "ok");

// 1. GET settings 应返回四个通道的就绪状态
r = await call("/api/settings");
const channels = r.data?.channels ?? [];
check("GET 返回 channels 列表", Array.isArray(channels) && channels.length === 4, `共 ${channels.length} 个`);
const names = channels.map((c) => c.channel).join(",");
check("四个通道齐全", names === "dingtalk,pushplus,serverchan,email", names);

// 2. 清掉旧配置，确认全部未就绪
await call("/api/settings", {
  method: "PUT",
  body: JSON.stringify({
    pushplus_token: "",
    serverchan_key: "",
    dingtalk_webhook: "",
    smtp_host: "",
  }),
});
r = await call("/api/settings");
const readyAfterClear = (r.data?.channels ?? []).filter((c) => c.ready).length;
check("清空后无通道就绪", readyAfterClear === 0, `就绪 ${readyAfterClear} 个`);

// 3. 只填 pushplus_token，应只有 pushplus 就绪
r = await call("/api/settings", {
  method: "PUT",
  body: JSON.stringify({ pushplus_token: "abc123token" }),
});
check("保存 pushplus token", r.status === 200);

r = await call("/api/settings");
const pp = (r.data?.channels ?? []).find((c) => c.channel === "pushplus");
const ding = (r.data?.channels ?? []).find((c) => c.channel === "dingtalk");
check("pushplus 已就绪", pp?.ready === true);
check("dingtalk 仍未就绪", ding?.ready === false);
check("token 掩码回显", r.data?.settings?.pushplus_token?.value === "••••••", r.data?.settings?.pushplus_token?.value);

// 4. 用掩码值回写，不能把真 token 覆盖成六个点
await call("/api/settings", { method: "PUT", body: JSON.stringify({ pushplus_token: "••••••" }) });
r = await call("/api/settings");
check("掩码回写不覆盖真值", (r.data?.channels ?? []).find((c) => c.channel === "pushplus")?.ready === true);

// 5. 测试发送：token 是假的，必须失败且给出原因（不能静默成功）
r = await call("/api/settings", { method: "POST", body: JSON.stringify({ channel: "pushplus" }) });
check("pushplus 假 token 报失败", r.data?.outcome?.ok === false, String(r.data?.outcome?.detail ?? "").slice(0, 60));

// 6. serverchan 未配置时的报错
r = await call("/api/settings", { method: "POST", body: JSON.stringify({ channel: "serverchan" }) });
check("serverchan 未配置报原因", r.data?.outcome?.ok === false && /SendKey/.test(r.data?.outcome?.detail ?? ""), r.data?.outcome?.detail);

// 7. 发送点菜：pushplus 已配置（假 token），结果里必须出现 pushplus 这一条
const today = new Date().toISOString().slice(0, 10);
const dishesRes = await call("/api/dishes");
const breakfastDish = (dishesRes.data?.dishes ?? []).find((d) => d.category === "breakfast");
await call("/api/plans", {
  method: "PUT",
  body: JSON.stringify({ date: today, plans: { breakfast: { dishIds: [breakfastDish.id] } } }),
});
r = await call("/api/send", { method: "POST", body: JSON.stringify({ date: today, scope: "me" }) });
const outcomeChannels = (r.data?.outcomes ?? []).map((o) => o.channel);
check("发送结果含 pushplus 通道", outcomeChannels.includes("pushplus"), outcomeChannels.join(","));
check("未配置的通道不出现", !outcomeChannels.includes("email"), outcomeChannels.join(","));

// 8. 全都没配置时，必须明确提示去设置，而不是假装成功
await call("/api/settings", { method: "PUT", body: JSON.stringify({ pushplus_token: "" }) });
r = await call("/api/send", { method: "POST", body: JSON.stringify({ date: today, scope: "me" }) });
check("零通道时提示去配置", r.data?.ok === false && /配置/.test(JSON.stringify(r.data?.outcomes ?? [])), String(r.data?.outcomes?.[0]?.detail ?? ""));

console.log(`\n===== ${pass}/${pass + fail} passed =====`);
if (fail) process.exit(1);
