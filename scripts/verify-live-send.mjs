/**
 * 线上「点菜 → 发送」端到端验证
 *
 * 目的：证明打开网页的人点一次发送，真的会推到配置好的钉钉群。
 * 接口级测试证明不了这件事（可能设置页配置没生效、可能推送通道 fallback 了）。
 *
 * 走真实 Chromium，按 ui-check-prod.mjs 里已经验证过的选择器操作。
 * 用法：node scripts/verify-live-send.mjs [baseUrl]
 */
import { chromium } from "playwright-core";

const BASE = process.argv[2] ?? "https://family-menu-six-sooty.vercel.app";
const CHROME =
  process.env.CHROME_PATH ??
  `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe`;

const STAMP = String(Date.now() % 100000);
const MEMBER = `验发${STAMP}`;
const PIN = "1234";

const sends = [];

async function signIn(page, name, pin) {
  await page.waitForSelector("form", { timeout: 25000 });
  const hasNameInput = (await page.locator('input[placeholder*="妈妈"]').count()) > 0;
  if (hasNameInput) {
    await page.locator('input[placeholder*="妈妈"]').fill(name);
  } else {
    const chip = page.locator(`button:has-text("${name}")`);
    if (await chip.count()) {
      await chip.first().click();
    } else {
      await page.locator('button:has-text("新建成员")').first().click();
      await page.waitForTimeout(250);
      await page.locator('input[placeholder*="妈妈"]').fill(name);
    }
  }
  await page.locator('input[inputmode="numeric"]').fill(pin);
  await page.locator('button[type="submit"]').click();
  await page.waitForFunction(
    () => document.body.innerText.includes("点菜") && document.body.innerText.includes("早餐"),
    { timeout: 25000 },
  );
  await page.waitForLoadState("networkidle");
}

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
  });
  const p = await ctx.newPage();
  p.on("response", async (r) => {
    if (r.url().includes("/api/send")) {
      sends.push({ status: r.status(), body: await r.text().catch(() => "") });
    }
  });

  await p.goto(BASE, { waitUntil: "networkidle", timeout: 45000 });
  await signIn(p, MEMBER, PIN);

  // 选两道早餐菜（用 seed 里确定存在的名字）
  await p.locator('button:has-text("+ 添加")').first().click();
  await p.waitForTimeout(1000);
  let picked = 0;
  for (const dish of ["小笼包", "煎饼果子"]) {
    const chip = p.locator(`button:has-text("${dish}")`).first();
    if (await chip.count()) {
      await chip.click();
      picked++;
      await p.waitForTimeout(250);
    }
  }
  const done = p.locator('button:has-text("完成"), button:has-text("确定")').first();
  if (await done.count()) await done.click();
  await p.waitForTimeout(900);
  console.log(`已选 ${picked} 道早餐菜`);

  // 发送
  await p.locator('button:has-text("发送")').first().click();
  await p.waitForTimeout(800);
  await p.locator('button:has-text("发送我这一天")').first().click();
  await p.waitForTimeout(9000);

  const sheet = await p.locator(".animate-sheet").innerText().catch(() => "(没有弹层)");
  console.log("\n=== POST /api/send ===");
  if (!sends.length) console.log("（没有捕获到请求）");
  for (const s of sends) console.log(s.status, s.body.slice(0, 900));
  console.log("\n=== 弹层文案 ===");
  console.log(sheet.slice(0, 800));
} finally {
  await browser.close();
}
