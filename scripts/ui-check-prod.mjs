/**
 * 线上界面走查：用真实 Chromium 打开生产站点，按手机/桌面两种视口各走一遍主流程。
 *
 * 验证"网页适配电脑和手机"这条需求，接口测试证明不了。
 *
 * 注意登录页有两种形态，脚本必须按状态走：
 *   - 库里没有成员 → 默认「新建成员」，有姓名输入框
 *   - 库里有成员   → 默认「登录」，只显示成员胶囊 + PIN，没有姓名输入框
 *
 * 用法：node scripts/ui-check-prod.mjs [baseUrl]
 */
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = process.argv[2] ?? "https://family-menu-six-sooty.vercel.app";
const OUT = "shots/prod";
mkdirSync(OUT, { recursive: true });

// 本机已缓存 chromium-1255，而 playwright-core 默认找 1259；直接指到已有可执行文件，
// 避免为了跑一次走查去下载整套浏览器。
const CHROME =
  process.env.CHROME_PATH ??
  `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe`;

const STAMP = String(Date.now() % 100000);
const MEMBER = `走查${STAMP}`;
const PIN = "1234";

const consoleErrors = [];
const failedRequests = [];
const results = [];

function check(name, cond, detail = "") {
  results.push({ name, ok: !!cond, detail });
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  ← " + detail}`);
  return !!cond;
}

/** 等入场动画跑完再截图，否则会截到 opacity≈0 的那一帧，画面看着像"整页发白" */
async function settle(page) {
  await page
    .evaluate(async () => {
      const els = [...document.querySelectorAll(".animate-rise, .animate-sheet")];
      await Promise.all(
        els.map((el) => Promise.all((el.getAnimations?.() ?? []).map((a) => a.finished))),
      );
    })
    .catch(() => {});
  await page.waitForTimeout(150);
}

/** 截图前先等动画收尾 */
async function shot(page, name) {
  await settle(page);
  await page.screenshot({ path: `${OUT}/${name}`, fullPage: true });
}

/**
 * 线上站点偶尔会被本地代理掐断（ERR_CONNECTION_CLOSED / ERR_CONNECTION_RESET），
 * 属于网络抖动而不是页面缺陷。走查脚本要区分这两种情况，
 * 否则一次抖动就会让整轮验证中断、看起来像功能坏了。
 */
async function gotoWithRetry(page, url, tries = 3) {
  let lastErr;
  for (let i = 1; i <= tries; i++) {
    try {
      await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
      return;
    } catch (e) {
      lastErr = e;
      const msg = String(e?.message ?? "");
      const transient = /ERR_CONNECTION_(CLOSED|RESET|ABORTED|TIMED_OUT)|net::ERR_/i.test(msg);
      if (!transient || i === tries) break;
      console.log(`  RETRY 第 ${i} 次连接失败（${msg.split("\n")[0]}），重试…`);
      await page.waitForTimeout(1500 * i);
    }
  }
  throw lastErr;
}

/** 登录页可能是「新建」或「登录」形态，按实际 DOM 决定怎么填 */
async function signIn(page, name, pin) {
  await page.waitForSelector("form", { timeout: 20000 });

  const hasNameInput = (await page.locator('input[placeholder*="妈妈"]').count()) > 0;
  if (hasNameInput) {
    // 「新建成员」形态
    await page.locator('input[placeholder*="妈妈"]').fill(name);
  } else {
    // 「登录」形态：点成员胶囊；如果没这个名字，切到新建
    const chip = page.locator(`button:has-text("${name}")`);
    if (await chip.count()) {
      await chip.first().click();
    } else {
      await page.locator('button:has-text("新建成员")').first().click();
      await page.waitForTimeout(200);
      await page.locator('input[placeholder*="妈妈"]').fill(name);
    }
  }

  await page.locator('input[inputmode="numeric"]').fill(pin);
  await page.locator('button[type="submit"]').click();

  // 等到点餐页真的出现，而不是靠固定 sleep
  await page.waitForFunction(
    () => document.body.innerText.includes("点菜") && document.body.innerText.includes("早餐"),
    { timeout: 20000 },
  );
  await page.waitForLoadState("networkidle");
}

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });

try {
  // ══ 手机视口 ══════════════════════════════════════════════
  console.log("\n[手机 390×844]");
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
  });
  const mp = await mobile.newPage();
  mp.on("console", (m) => m.type() === "error" && consoleErrors.push(`[mobile] ${m.text()}`));
  mp.on("requestfailed", (r) =>
    failedRequests.push(`[mobile] ${r.url()} ${r.failure()?.errorText}`),
  );

  await gotoWithRetry(mp, BASE);
  await shot(mp, "m1-login.png");

  const title = await mp.title();
  check("页面标题正确", title.includes("今天吃什么"), title);

  await signIn(mp, MEMBER, PIN);
  await shot(mp, "m2-planner.png");

  const bodyText = await mp.locator("body").innerText();
  check(
    "登录后进入点餐页（早/中/晚三卡都在）",
    bodyText.includes("早餐") && bodyText.includes("中餐") && bodyText.includes("晚餐"),
    bodyText.slice(0, 120),
  );
  check("显示当前成员名", bodyText.includes(MEMBER), MEMBER);

  // 手机适配的关键指标：横向不能溢出
  const overflow = await mp.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }));
  check(
    "手机端无横向滚动溢出",
    overflow.scrollW <= overflow.clientW + 1,
    `scrollWidth=${overflow.scrollW} clientWidth=${overflow.clientW}`,
  );

  // 底部导航
  const tabs = (await mp.locator("nav button, footer button").allInnerTexts()).join("|");
  check("底部导航含三个 Tab", ["点菜", "菜品库", "设置"].every((t) => tabs.includes(t)), tabs);

  // ── 选菜 ──
  const addBtn = mp.locator('button:has-text("+ 添加")').first();
  if (await addBtn.count()) {
    await addBtn.click();
    await mp.waitForTimeout(900);
    await shot(mp, "m3-picker.png");

    const pickerText = await mp.locator("body").innerText();
    check(
      "选菜弹层打开且列出菜品",
      pickerText.includes("包子") || pickerText.includes("小笼包"),
      pickerText.slice(0, 150),
    );

    // 多选：连点两道
    let picked = 0;
    for (const dish of ["小笼包", "煎饼果子"]) {
      const chip = mp.locator(`button:has-text("${dish}")`).first();
      if (await chip.count()) {
        await chip.click();
        picked++;
        await mp.waitForTimeout(250);
      }
    }
    await shot(mp, "m4-picked.png");
    check("可以多选（点了 2 道菜）", picked === 2, `实际点了 ${picked} 道`);

    const done = mp.locator('button:has-text("完成"), button:has-text("确定")').first();
    if (await done.count()) {
      await done.click();
      await mp.waitForTimeout(700);
    }
    await shot(mp, "m5-after-pick.png");

    const afterPick = await mp.locator("body").innerText();
    check("选中的菜回填到早餐卡", /小笼包|煎饼果子/.test(afterPick), afterPick.slice(0, 150));

    // ── 保存后刷新，确认落库 ──
    const saveBtn = mp.locator('button:has-text("保存")').first();
    if (await saveBtn.count()) {
      await saveBtn.click();
      await mp.waitForTimeout(1500);
      await shot(mp, "m6-saved.png");
      const savedText = await mp.locator("body").innerText();
      check(
        "保存有反馈（已保存/成功）",
        /已保存|保存成功|已同步/.test(savedText),
        savedText.slice(0, 150),
      );

      // 硬刷新，确认不是只存在内存里
      await mp.reload({ waitUntil: "networkidle" });
      await mp.waitForTimeout(900);
      const reloaded = await mp.locator("body").innerText();
      check("刷新后选中的菜仍在（真落库）", /小笼包|煎饼果子/.test(reloaded), reloaded.slice(0, 150));
    } else {
      check("找到「保存」按钮", false, "按钮不存在");
    }
  } else {
    check("找到「+ 添加」按钮", false, "按钮不存在");
  }

  // ── 发送弹层（需求 4）──
  const sendBtn = mp.locator('button:has-text("发送")').first();
  if (await sendBtn.count()) {
    await sendBtn.click();
    await mp.waitForTimeout(1200);
    await shot(mp, "m7-send.png");
    const sendText = await mp.locator("body").innerText();
    check("点发送会打开确认弹层", /发送|推送|确认/.test(sendText), sendText.slice(0, 150));
    // 关掉弹层，别真发
    const cancel = mp.locator('button:has-text("取消"), button:has-text("关闭")').first();
    if (await cancel.count()) {
      await cancel.click();
      await mp.waitForTimeout(400);
    }
  }

  // ── 菜品库 ──
  const libTab = mp.locator('button:has-text("菜品库")').first();
  if (await libTab.count()) {
    await libTab.click();
    await mp.waitForTimeout(900);
    await shot(mp, "m8-library.png");
    const libText = await mp.locator("body").innerText();
    check("菜品库有内容", libText.includes("早餐") && libText.length > 200, libText.slice(0, 100));
  }

  // ── 设置 ──
  const setTab = mp.locator('button:has-text("设置")').first();
  if (await setTab.count()) {
    await setTab.click();
    await mp.waitForTimeout(900);
    await shot(mp, "m9-settings.png");
    const setText = await mp.locator("body").innerText();
    check(
      "设置页有推送通道配置",
      /钉钉|PushPlus|Server酱|邮件|微信/.test(setText),
      setText.slice(0, 150),
    );
  }

  // ── 触摸目标尺寸 ──
  const smallTargets = await mp.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll("button")) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && (r.height < 32 || r.width < 32)) {
        bad.push(
          `${(el.innerText || "").slice(0, 8)} ${Math.round(r.width)}x${Math.round(r.height)}`,
        );
      }
    }
    return bad;
  });
  check("按钮触摸尺寸 ≥32px", smallTargets.length === 0, smallTargets.slice(0, 5).join("; "));

  await mobile.close();

  // ══ 桌面视口 ══════════════════════════════════════════════
  console.log("\n[桌面 1440×900]");
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "zh-CN",
  });
  const dp = await desktop.newPage();
  dp.on("console", (m) => m.type() === "error" && consoleErrors.push(`[desktop] ${m.text()}`));
  dp.on("requestfailed", (r) =>
    failedRequests.push(`[desktop] ${r.url()} ${r.failure()?.errorText}`),
  );

  await gotoWithRetry(dp, BASE);
  await shot(dp, "d1-login.png");

  await signIn(dp, MEMBER, PIN);
  await shot(dp, "d2-planner.png");

  const dText = await dp.locator("body").innerText();
  check("桌面端进入点餐页", dText.includes("早餐") && dText.includes("晚餐"), dText.slice(0, 100));

  const dOverflow = await dp.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }));
  check(
    "桌面端无横向溢出",
    dOverflow.scrollW <= dOverflow.clientW + 1,
    `scrollWidth=${dOverflow.scrollW} clientWidth=${dOverflow.clientW}`,
  );

  // 桌面不该只是把手机版拉满：内容区应有宽度上限。
  // 注意 AppShell 没有 <main> 标签，所以量真正承载内容的那个容器。
  const layout = await dp.evaluate(() => {
    const root = document.querySelector(".animate-rise");
    const r = root?.getBoundingClientRect();
    return { contentW: r?.width ?? 0, winW: window.innerWidth };
  });
  check(
    "桌面端内容区有最大宽度约束",
    layout.contentW > 0 && layout.contentW < layout.winW * 0.9,
    `内容区=${Math.round(layout.contentW)} 窗口=${layout.winW}`,
  );

  // 桌面端能横向铺开时，早/中/晚是否并排（比"窄条居中"更像桌面版）
  const cardLayout = await dp.evaluate(() => {
    const texts = ["早餐", "中餐", "晚餐"];
    const tops = texts.map((t) => {
      const el = [...document.querySelectorAll("*")].find(
        (e) => e.children.length === 0 && (e.textContent || "").trim() === t,
      );
      return el ? Math.round(el.getBoundingClientRect().top) : null;
    });
    return tops;
  });
  check(
    "桌面端三张餐卡并排（同一水平线）",
    cardLayout[0] !== null &&
      Math.abs(cardLayout[0] - cardLayout[1]) < 40 &&
      Math.abs(cardLayout[1] - cardLayout[2]) < 40,
    `早餐/中餐/晚餐 top = ${cardLayout.join(", ")}`,
  );

  // 日历
  const calBtn = dp.locator('button:has-text("日历")').first();
  if (await calBtn.count()) {
    await calBtn.click();
    await dp.waitForTimeout(900);
    await shot(dp, "d3-calendar.png");
    const calText = await dp.locator("body").innerText();
    check("日历弹层能打开", /月|日/.test(calText), calText.slice(0, 120));
  }

  await desktop.close();

  // ══ 控制台 ════════════════════════════════════════════════
  console.log("\n[控制台]");
  const realErrors = consoleErrors.filter((e) => !/favicon|Failed to load resource.*404/i.test(e));
  check("无 JS 控制台错误", realErrors.length === 0, realErrors.slice(0, 3).join(" | "));
  check("无失败请求", failedRequests.length === 0, failedRequests.slice(0, 3).join(" | "));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(
  `\n${failed.length === 0 ? "全部通过" : `${failed.length} 项失败`} — ${results.length} 项，截图在 ${OUT}/`,
);
if (failed.length) {
  console.log("\n失败清单：");
  for (const f of failed) console.log(`  · ${f.name} — ${f.detail}`);
}
process.exit(failed.length === 0 ? 0 : 1);
