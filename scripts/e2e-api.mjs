const BASE = process.env.BASE ?? "http://127.0.0.1:3100";
let cookie = "";

async function call(path, opts = {}) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
      ...(opts.headers ?? {}),
    },
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  for (const c of setCookie) {
    if (c.startsWith("fm_session=")) cookie = c.split(";")[0];
  }
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, json };
}

const results = [];
function check(name, cond, detail = "") {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  → " + detail : ""}`);
}

(async () => {
  // 1. 未登录时 API 应 401
  let r = await call("/api/dishes");
  check("未登录访问菜品库返回 401", r.status === 401, `status=${r.status}`);

  // 2. 注册
  r = await call("/api/auth", {
    method: "POST",
    body: JSON.stringify({ action: "register", name: "测试爸爸", pin: "1234" }),
  });
  check("注册成员", r.status === 200 && r.json.ok, JSON.stringify(r.json).slice(0, 120));

  // 3. 重复注册应失败
  const saved = cookie;
  cookie = "";
  r = await call("/api/auth", {
    method: "POST",
    body: JSON.stringify({ action: "register", name: "测试爸爸", pin: "1234" }),
  });
  check("重复注册被拒", r.status === 400, r.json.error);
  cookie = saved;

  // 4. 登录（错误 PIN）
  cookie = "";
  r = await call("/api/auth", {
    method: "POST",
    body: JSON.stringify({ action: "login", name: "测试爸爸", pin: "9999" }),
  });
  check("错误 PIN 被拒", r.status === 400, r.json.error);

  // 5. 正确登录
  r = await call("/api/auth", {
    method: "POST",
    body: JSON.stringify({ action: "login", name: "测试爸爸", pin: "1234" }),
  });
  check("正确 PIN 登录", r.status === 200 && r.json.ok);

  // 6. 菜品库有预置数据
  r = await call("/api/dishes");
  const dishes = r.json.dishes ?? [];
  check("预置菜品已灌入", dishes.length >= 60, `${dishes.length} 道`);
  const bf = dishes.filter((d) => d.category === "breakfast" && d.kind === "dish");
  check(
    "早餐含包子/小笼包/手抓饼",
    ["包子", "小笼包", "手抓饼"].every((n) => bf.some((d) => d.name === n)),
    bf.slice(0, 5).map((d) => d.name).join("/"),
  );

  // 7. 新增菜品
  r = await call("/api/dishes", {
    method: "POST",
    body: JSON.stringify({ name: "测试煎蛋", category: "breakfast", kind: "dish", note: "少油" }),
  });
  const newDish = r.json.dish;
  check("新增菜品", r.status === 200 && newDish?.name === "测试煎蛋", `id=${newDish?.id}`);

  // 8. 重复新增（应复活而不是报错）
  r = await call("/api/dishes", {
    method: "POST",
    body: JSON.stringify({ name: "测试煎蛋", category: "breakfast", kind: "dish" }),
  });
  check("同名菜品去重", r.status === 200 && r.json.revived === true);

  // 9. 改名
  r = await call(`/api/dishes/${newDish.id}`, {
    method: "PATCH",
    body: JSON.stringify({ name: "测试荷包蛋" }),
  });
  check("改名", r.status === 200 && r.json.dish?.name === "测试荷包蛋");

  // 10. 跨餐次非法分类应被拒
  r = await call("/api/dishes", {
    method: "POST",
    body: JSON.stringify({ name: "非法", category: "supper", kind: "dish" }),
  });
  check("非法餐次被拒", r.status === 400, r.json.error);

  // 11. 存一天的餐（只选早餐 + 晚餐甜点）
  const bfDish = bf[0].id;
  const bfDessert = dishes.find((d) => d.category === "breakfast" && d.kind === "dessert").id;
  const dinnerDessert = dishes.find((d) => d.category === "dinner" && d.kind === "dessert").id;
  const today = new Date().toISOString().slice(0, 10);
  r = await call("/api/plans", {
    method: "PUT",
    body: JSON.stringify({
      date: today,
      plans: {
        breakfast: { dishIds: [bfDish, bfDessert], note: "早起一点" },
        dinner: { dishIds: [dinnerDessert], note: "" },
      },
    }),
  });
  check("保存多餐多选", r.status === 200 && r.json.saved === 2, JSON.stringify(r.json));

  // 12. 读回
  r = await call(`/api/plans?date=${today}`);
  const plans = r.json.plans ?? {};
  check(
    "读回早餐 2 道 + 晚餐 1 道",
    plans.breakfast?.dishIds.length === 2 && plans.dinner?.dishIds.length === 1,
    JSON.stringify(plans).slice(0, 160),
  );
  check("备注保存", plans.breakfast?.note === "早起一点", plans.breakfast?.note);

  // 13. 跨餐次菜品塞进早餐应被拒
  const lunchDish = dishes.find((d) => d.category === "lunch" && d.kind === "dish").id;
  r = await call("/api/plans", {
    method: "PUT",
    body: JSON.stringify({ date: today, plans: { breakfast: { dishIds: [lunchDish] } } }),
  });
  check("跨餐次菜品被拒", r.status === 400, r.json.error);

  // 14. 月度打点
  const month = today.slice(0, 7);
  r = await call(`/api/plans?month=${month}`);
  check("月度打点包含今天", (r.json.days ?? []).some((x) => x.d === today));

  // 15. 清空（传空对象）
  r = await call("/api/plans", {
    method: "PUT",
    body: JSON.stringify({ date: today, plans: {} }),
  });
  r = await call(`/api/plans?date=${today}`);
  check("清空当天", Object.keys(r.json.plans ?? {}).length === 0);

  // 16. 发送：无配置时应失败但给出原因
  r = await call("/api/send", {
    method: "POST",
    body: JSON.stringify({ date: today, scope: "me" }),
  });
  check("没选菜时发送被拒", r.status === 400, r.json.error);

  // 17. 重新选菜后发送（无 webhook 配置 → 502 + 明确原因）
  await call("/api/plans", {
    method: "PUT",
    body: JSON.stringify({ date: today, plans: { lunch: { dishIds: [lunchDish] } } }),
  });
  r = await call("/api/send", {
    method: "POST",
    body: JSON.stringify({ date: today, scope: "me" }),
  });
  check(
    "未配置推送时返回失败原因",
    r.status === 502 && Array.isArray(r.json.outcomes) && r.json.outcomes[0].ok === false,
    r.json.outcomes?.[0]?.detail,
  );
  check("推送预览含菜名", (r.json.preview ?? "").includes("中餐"), (r.json.preview ?? "").slice(0, 60).replace(/\n/g, " / "));

  // 18. 设置读写
  r = await call("/api/settings", {
    method: "PUT",
    body: JSON.stringify({ dingtalk_webhook: "https://example.com/hook", mail_to: "a@b.com" }),
  });
  check("保存推送配置", r.status === 200);
  r = await call("/api/settings");
  check("webhook 掩码回显", r.json.settings?.dingtalk_webhook?.value === "••••••");
  check("非密钥字段明文回显", r.json.settings?.mail_to?.value === "a@b.com");

  // 19. 删除菜品
  r = await call(`/api/dishes/${newDish.id}`, { method: "DELETE" });
  check("删除菜品", r.status === 200);

  // 20. 登出
  r = await call("/api/auth", { method: "POST", body: JSON.stringify({ action: "logout" }) });
  r = await call("/api/dishes");
  check("登出后回到 401", r.status === 401);

  const failed = results.filter((x) => !x.ok);
  console.log(`\n===== ${results.length - failed.length}/${results.length} passed =====`);
  if (failed.length) {
    console.log("FAILED:", failed.map((f) => f.name).join(", "));
    process.exit(1);
  }
})().catch((e) => {
  console.error("TEST CRASH:", e);
  process.exit(1);
});
