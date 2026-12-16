// 临时验证脚本：二级分类在「点菜 + 保存 + 回读 + 推送文案」全链路是否正确
const B = "http://127.0.0.1:3123";
let cookie = "";

async function req(path, opts = {}) {
  const res = await fetch(B + path, {
    ...opts,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...(cookie ? { Cookie: cookie } : {}),
      ...(opts.headers || {}),
    },
  });
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text.slice(0, 200);
  }
  return { status: res.status, data };
}

const log = (...a) => console.log(...a);

(async () => {
  // 登录（没有就注册）
  let login = await req("/api/auth", {
    method: "POST",
    body: JSON.stringify({ action: "login", name: "分类验证", pin: "1234" }),
  });
  if (login.status !== 200) {
    login = await req("/api/auth", {
      method: "POST",
      body: JSON.stringify({ action: "register", name: "分类验证", pin: "1234" }),
    });
  }
  log("登录:", login.status, JSON.stringify(login.data));

  const { data } = await req("/api/dishes");
  const all = data.dishes;
  log("菜品总数:", all.length);

  const pick = (cat, course, n) =>
    all.filter((d) => d.category === cat && d.course === course).slice(0, n).map((d) => d.id);

  const bf = [...pick("breakfast", "staple", 2), ...pick("breakfast", "meat", 1), ...pick("breakfast", "soup", 1)];
  const ln = [...pick("lunch", "staple", 1), ...pick("lunch", "meat", 2), ...pick("lunch", "veg", 2), ...pick("lunch", "soup", 1)];
  const dn = [...pick("dinner", "meat", 2), ...pick("dinner", "veg", 1), ...pick("dinner", "dessert", 1)];
  log("选中的 id:", { bf, ln, dn });

  const put = await req("/api/plans", {
    method: "PUT",
    body: JSON.stringify({
      date: "2026-12-18",
      plans: {
        breakfast: { dishIds: bf, note: "" },
        lunch: { dishIds: ln, note: "少放辣" },
        dinner: { dishIds: dn, note: "" },
      },
    }),
  });
  log("PUT plans:", put.status, JSON.stringify(put.data));

  const get = await req("/api/plans?date=2026-12-18");
  const p = get.data.plans;
  log("回读:", JSON.stringify({
    bf: p.breakfast?.dishIds.length,
    ln: p.lunch?.dishIds.length,
    dn: p.dinner?.dishIds.length,
    note: p.lunch?.note,
  }));
  const same =
    JSON.stringify([...p.breakfast.dishIds].sort((a, b) => a - b)) === JSON.stringify([...bf].sort((a, b) => a - b)) &&
    JSON.stringify([...p.lunch.dishIds].sort((a, b) => a - b)) === JSON.stringify([...ln].sort((a, b) => a - b)) &&
    JSON.stringify([...p.dinner.dishIds].sort((a, b) => a - b)) === JSON.stringify([...dn].sort((a, b) => a - b));
  log("回读一致:", same ? "PASS" : "FAIL");

  // 只点一餐也要能存（需求 2）
  const one = await req("/api/plans", {
    method: "PUT",
    body: JSON.stringify({ date: "2026-12-19", plans: { lunch: { dishIds: ln.slice(0, 2), note: "" } } }),
  });
  const getOne = await req("/api/plans?date=2026-12-19");
  log("只点一餐:", one.status, JSON.stringify(Object.keys(getOne.data.plans)));

  // 推送文案预览（不发真消息，看渲染结果）
  const send = await req("/api/send", {
    method: "POST",
    body: JSON.stringify({ date: "2026-12-18", scope: "me", dryRun: true }),
  });
  log("send 状态:", send.status);
  log("---- 推送文案 ----");
  log(send.data.preview ?? JSON.stringify(send.data));
  log("---- 发送结果 ----");
  log(JSON.stringify(send.data.outcomes));

  // 清理
  await req("/api/plans", { method: "PUT", body: JSON.stringify({ date: "2026-12-18", plans: {} }) });
  await req("/api/plans", { method: "PUT", body: JSON.stringify({ date: "2026-12-19", plans: {} }) });
  log("已清理测试点菜数据");
})();
