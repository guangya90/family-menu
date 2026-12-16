/**
 * 线上端到端冒烟测试 —— 直接打生产环境，验证真实链路。
 *
 * 覆盖：登录鉴权 / 菜品增删改查 / 按日点多餐 / 只点一餐 / 甜点 / 发送提示 / 越权拦截
 *
 * 设计要点：
 *  - 每次用带时间戳的唯一菜名，避免和库里的预置菜撞唯一约束
 *  - 菜品库是**全家共享**的（schema 里 UNIQUE(name,category,kind) 没有 member 维度），
 *    所以"别人删不掉我的菜"这条不成立，这里改成验证"共享库能被家人维护"
 *  - 跑完自动清理自己造的成员和菜，不在生产库留垃圾
 *
 * 用法：node scripts/e2e-prod.mjs [baseUrl]
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const { Client } = pg;
const BASE = process.argv[2] ?? "https://family-menu-six-sooty.vercel.app";
const STAMP = String(Date.now() % 100000);

let pass = 0;
const failures = [];
function ok(name, cond, detail = "") {
  if (cond) {
    pass++;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push({ name, detail });
    console.log(`  FAIL  ${name}  ${detail}`);
  }
}

let COOKIE = "";
async function req(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (COOKIE) headers.Cookie = COOKIE;
  const r = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const c of r.headers.getSetCookie?.() ?? []) COOKIE = c.split(";")[0];
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* 非 JSON 保留原文 */
  }
  return { status: r.status, json, text };
}

/** 家庭时区的今天 */
const TODAY = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

const MEMBER = `自测${STAMP}`;

(async () => {
  console.log(`目标：${BASE}\n成员：${MEMBER}\n`);

  // ── 1. 鉴权 ──────────────────────────────────────────────
  console.log("[1] 鉴权");
  let r = await req("/api/dishes");
  ok("未登录访问菜品库被拦", r.status === 401, `status=${r.status}`);

  r = await req("/api/auth", { method: "POST", body: { action: "register", name: MEMBER, pin: "1234" } });
  ok("注册成功", r.status === 200 && r.json?.ok === true, r.text.slice(0, 120));
  ok("拿到会话 cookie", COOKIE.startsWith("fm_session="), COOKIE.slice(0, 24));

  r = await req("/api/auth");
  ok("会话可读回", r.json?.session?.name === MEMBER, JSON.stringify(r.json?.session));

  // 登出后应失效
  const saved = COOKIE;
  r = await req("/api/auth", { method: "POST", body: { action: "logout" } });
  ok("登出成功", r.status === 200, r.text.slice(0, 100));
  r = await req("/api/dishes");
  ok("登出后访问被拦", r.status === 401, `status=${r.status}`);
  COOKIE = saved;

  // ── 2. 菜品增删改查 ──────────────────────────────────────
  console.log("\n[2] 菜品增删改查");
  const mk = async (name, category, kind) => {
    const x = await req("/api/dishes", { method: "POST", body: { name, category, kind } });
    return { status: x.status, dish: x.json?.dish, raw: x.text, revived: x.json?.revived };
  };

  const n1 = `包子${STAMP}`;
  const n2 = `小笼包${STAMP}`;
  const n3 = `手抓饼${STAMP}`;
  const nd = `红豆双皮奶${STAMP}`;

  const baozi = await mk(n1, "breakfast", "dish");
  ok("新增早餐菜", baozi.status === 200 && baozi.dish?.id > 0, baozi.raw.slice(0, 120));
  const xiaolong = await mk(n2, "breakfast", "dish");
  ok("新增第二道早餐菜", xiaolong.status === 200, xiaolong.raw.slice(0, 120));
  const bing = await mk(n3, "breakfast", "dish");
  ok("新增第三道早餐菜", bing.status === 200, bing.raw.slice(0, 120));
  const dessert = await mk(nd, "lunch", "dessert");
  ok("新增甜点（kind=dessert）", dessert.status === 200 && dessert.dish?.kind === "dessert", dessert.raw.slice(0, 120));

  // 中餐菜（验证跨餐次校验）
  const lunchDish = await mk(`青椒肉丝${STAMP}`, "lunch", "dish");
  ok("新增中餐菜", lunchDish.status === 200, lunchDish.raw.slice(0, 120));

  // 晚餐菜（点晚餐用，餐次必须对得上）
  const dinnerDish = await mk(`红烧带鱼${STAMP}`, "dinner", "dish");
  ok("新增晚餐菜", dinnerDish.status === 200, dinnerDish.raw.slice(0, 120));

  // 重名幂等：返回同一道菜，不产生重复
  const dup = await mk(n1, "breakfast", "dish");
  ok("同餐次重名不产生重复条目", dup.status === 200 && dup.dish?.id === baozi.dish.id, dup.raw.slice(0, 140));

  // 改名
  const newName = `鲜肉包子${STAMP}`;
  r = await req(`/api/dishes/${baozi.dish.id}`, { method: "PATCH", body: { name: newName } });
  ok("改名生效", r.status === 200, r.text.slice(0, 140));

  let list = await req("/api/dishes");
  ok("改名后可查到新名字", list.json?.dishes?.find((d) => d.id === baozi.dish.id)?.name === newName);

  // 非法餐次
  r = await req("/api/dishes", { method: "POST", body: { name: `坏餐次${STAMP}`, category: "supper", kind: "dish" } });
  ok("非法餐次被拒", r.status === 400, r.text.slice(0, 120));

  // 空菜名
  r = await req("/api/dishes", { method: "POST", body: { name: "  ", category: "lunch", kind: "dish" } });
  ok("空菜名被拒", r.status === 400, r.text.slice(0, 120));

  // ── 3. 日历点餐 ──────────────────────────────────────────
  console.log("\n[3] 日历点餐");
  const bIds = [baozi.dish.id, xiaolong.dish.id, bing.dish.id];

  r = await req("/api/plans", {
    method: "PUT",
    body: {
      date: TODAY,
      plans: {
        breakfast: { dishIds: bIds, note: "少放辣" },
        lunch: { dishIds: [dessert.dish.id, lunchDish.dish.id], note: "" },
      },
    },
  });
  ok("保存早餐+中餐", r.status === 200 && r.json?.ok, r.text.slice(0, 150));

  r = await req(`/api/plans?date=${TODAY}`);
  const plans = r.json?.plans ?? {};
  ok("早餐读回 3 道", plans.breakfast?.dishIds?.length === 3, JSON.stringify(plans.breakfast));
  ok("早餐备注保留", plans.breakfast?.note === "少放辣", plans.breakfast?.note);
  ok("中餐读回 2 道（菜+甜点）", plans.lunch?.dishIds?.length === 2, JSON.stringify(plans.lunch));
  ok("晚餐未选则不出现", plans.dinner === undefined, JSON.stringify(plans.dinner));

  // 只点晚餐（验证"可只选其中一餐"）
  r = await req("/api/plans", {
    method: "PUT",
    body: { date: TODAY, plans: { dinner: { dishIds: [dinnerDish.dish.id], note: "多做点" } } },
  });
  ok("只保存晚餐不报错", r.status === 200, r.text.slice(0, 150));

  r = await req(`/api/plans?date=${TODAY}`);
  const p2 = r.json?.plans ?? {};
  ok("晚餐已保存", p2.dinner?.dishIds?.length === 1, JSON.stringify(p2.dinner));
  ok("整体覆盖语义：早餐已清空", p2.breakfast === undefined, JSON.stringify(p2.breakfast));

  // 跨餐次校验：把早餐的菜塞进晚餐应被拒
  r = await req("/api/plans", {
    method: "PUT",
    body: { date: TODAY, plans: { dinner: { dishIds: bIds, note: "" } } },
  });
  ok("跨餐次选菜被拒", r.status === 400, r.text.slice(0, 150));

  // 月历打点
  r = await req(`/api/plans?month=${TODAY.slice(0, 7)}`);
  ok(
    "月历能返回有安排的日子",
    Array.isArray(r.json?.days) && r.json.days.some((d) => d.d === TODAY),
    r.text.slice(0, 150),
  );

  // 非法日期
  r = await req("/api/plans?date=2026-02-30");
  ok("非法日期被拒", r.status === 400, r.text.slice(0, 120));

  // ── 4. 发送 ──────────────────────────────────────────────
  console.log("\n[4] 发送");
  await req("/api/plans", {
    method: "PUT",
    body: { date: TODAY, plans: { dinner: { dishIds: [dinnerDish.dish.id], note: "多煮点" } } },
  });
  r = await req("/api/send", { method: "POST", body: { date: TODAY } });
  const outcomes = r.json?.outcomes ?? [];
  ok("发送接口返回通道结果", Array.isArray(outcomes) && outcomes.length > 0, r.text.slice(0, 200));
  const noChannel =
    outcomes.length > 0 &&
    outcomes.every((o) => o.ok === false) &&
    outcomes.some((o) => String(o.detail).includes("还没有配置"));
  ok("未配通道时明确提示去配置（不假成功）", r.json?.ok === false && noChannel, JSON.stringify(outcomes).slice(0, 250));
  ok("消息预览包含所选菜名", (r.json?.preview ?? "").includes(`红烧带鱼${STAMP}`), (r.json?.preview ?? "").slice(0, 100));

  // 没选菜的日子发送应被拦
  r = await req("/api/send", { method: "POST", body: { date: "2020-01-01" } });
  ok("空日子发送被拦", r.status === 400, r.text.slice(0, 150));

  // ── 5. 删除 ──────────────────────────────────────────────
  console.log("\n[5] 删除");
  r = await req(`/api/dishes/${bing.dish.id}`, { method: "DELETE" });
  ok("删除菜品成功", r.status === 200, r.text.slice(0, 120));
  list = await req("/api/dishes");
  ok("删除后不再出现", list.json?.dishes?.find((d) => d.id === bing.dish.id) === undefined);

  // 重复删除
  r = await req(`/api/dishes/${bing.dish.id}`, { method: "DELETE" });
  ok("重复删除返回 404", r.status === 404, `status=${r.status}`);

  // 菜品库是全家共享的：另一成员也能维护（这是设计，不是漏洞）
  const myCookie = COOKIE;
  COOKIE = "";
  await req("/api/auth", { method: "POST", body: { action: "register", name: MEMBER + "b", pin: "1234" } });
  r = await req(`/api/dishes/${baozi.dish.id}`, { method: "PATCH", body: { note: "家人补的备注" } });
  ok("共享菜库：家人可维护同一道菜", r.status === 200, r.text.slice(0, 120));
  COOKIE = myCookie;

  // ── 汇总 ────────────────────────────────────────────────
  console.log(`\n${"─".repeat(44)}`);
  console.log(`通过 ${pass} / ${pass + failures.length}`);
  if (failures.length) {
    console.log("\n失败项：");
    for (const f of failures) console.log(`  - ${f.name}  ${f.detail}`);
  }
  return failures.length === 0;
})()
  .then(async (allPassed) => {
    await cleanup();
    process.exit(allPassed ? 0 : 1);
  })
  .catch(async (e) => {
    console.error("测试脚本异常：", e);
    await cleanup();
    process.exit(1);
  });

/** 清掉本次测试造的成员和菜 */
async function cleanup() {
  console.log("\n[清理] 移除本次测试数据…");
  const env = {};
  try {
    const raw = readFileSync(".env.local", "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch {
    console.log("  没有 .env.local，跳过直连清理");
    return;
  }
  const url = env.DATABASE_URL || env.POSTGRES_URL;
  if (!url) {
    console.log("  没有连接串，跳过直连清理");
    return;
  }
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  try {
    await c.connect();
    const dm = await c.query(`DELETE FROM members WHERE name LIKE $1 RETURNING id`, [`${MEMBER}%`]);
    const dd = await c.query(`DELETE FROM dishes WHERE name LIKE $1 RETURNING id`, [`%${STAMP}`]);
    const dp = await c.query(
      `DELETE FROM meal_plans p WHERE NOT EXISTS (SELECT 1 FROM meal_plan_items i WHERE i.plan_id = p.id) RETURNING id`,
    );
    console.log(`  删除成员 ${dm.rowCount}、菜品 ${dd.rowCount}、孤立餐次 ${dp.rowCount}`);
  } catch (e) {
    console.log("  清理失败：", e.message);
  } finally {
    await c.end().catch(() => {});
  }
}
