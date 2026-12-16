/**
 * 二级分类（主食 / 素菜 / 荤菜 / 汤品）界面走查
 *
 * 只在本地 dev（默认 http://127.0.0.1:3123）跑，验证：
 *   1. 点菜弹层按二级分类分段展示，且各段能选菜
 *   2. 餐卡上已选菜品按二级分类分行展示
 *   3. 刷新后仍然记得（真的落库了）
 *   4. 菜品库能按二级分类筛选、新增时能指定分类
 *   5. 桌面视口三列餐卡正常
 *
 * 用法：node scripts/ui-check-course.mjs [baseUrl]
 */
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = process.argv[2] ?? "http://127.0.0.1:3123";
const OUT = "shots/course";
mkdirSync(OUT, { recursive: true });

const CHROME =
  process.env.CHROME_PATH ??
  `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe`;

const STAMP = String(Date.now() % 100000);
const MEMBER = `分类${STAMP}`;
const PIN = "1234";

let pass = 0;
const fails = [];
function ok(name, cond, detail = "") {
  if (cond) {
    pass++;
    console.log(`  PASS  ${name}`);
  } else {
    fails.push({ name, detail });
    console.log(`  FAIL  ${name}  ${detail}`);
  }
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}`, fullPage: true });

/** 登录（没有就新建），等到点菜页真的出现为止 */
async function ensureLogin(page) {
  await page.goto(BASE, { waitUntil: "networkidle" });

  if ((await page.locator('button:has-text("保存")').count()) > 0) return; // 已登录

  const nameInput = page.locator('input[placeholder*="妈妈"]');

  // 新建成员：填名字 + PIN
  if ((await nameInput.count()) === 0) {
    await page.locator('button:has-text("新建成员")').first().click();
    await nameInput.waitFor({ timeout: 10000 });
  }
  await nameInput.fill(MEMBER);
  await page.locator('input[inputmode="numeric"]').fill(PIN);
  await page.locator('button[type="submit"]').click();

  // 名字已被占用（比如桌面端复用手机端刚建的那个）→ 切到「登录」再来一次
  await page.waitForTimeout(1500);
  if ((await page.locator('button:has-text("保存")').count()) === 0) {
    const loginTab = page.locator('button:has-text("登录")').first();
    if ((await loginTab.count()) > 0) {
      await loginTab.click();
      await page.waitForTimeout(400);
      if ((await nameInput.count()) > 0) await nameInput.fill(MEMBER);
      await page.locator('input[inputmode="numeric"]').fill(PIN);
      await page.locator('button[type="submit"]').click();
    }
  }

  await page.locator('button:has-text("保存")').first().waitFor({ timeout: 25000 });
  await page.waitForTimeout(800);
}

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });

try {
  // ---------------- 手机 ----------------
  console.log("\n== 手机视口 390x844 ==");
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const mp = await mobile.newPage();
  const consoleErrors = [];
  mp.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });

  await ensureLogin(mp);
  ok("登录成功（进入点菜页）", (await mp.locator('button:has-text("保存")').count()) > 0);
  await shot(mp, "m1-planner.png");

  // 打开早餐的点菜弹层
  await mp.locator('button:has-text("+ 添加")').first().click();
  await mp.waitForTimeout(700);
  const pickerText = await mp.locator("body").innerText();
  ok("弹层出现二级分类分段", /主食|素菜|荤菜|汤品/.test(pickerText));
  ok("弹层提示按分类挑", /按主食 \/ 素菜/.test(pickerText));
  await shot(mp, "m2-picker-groups.png");

  // 选 主食(包子) + 汤品(豆浆)
  const baozi = mp.locator('button:has-text("包子")').first();
  ok("主食段能找到「包子」", (await baozi.count()) > 0);
  await baozi.click();
  const doujiang = mp.locator('button:has-text("豆浆")').first();
  ok("汤品段能找到「豆浆」", (await doujiang.count()) > 0);
  await doujiang.click();
  await mp.waitForTimeout(300);
  await shot(mp, "m3-picker-selected.png");

  await mp.locator('button:has-text("确定")').first().click();
  await mp.waitForTimeout(600);
  const cardText = await mp.locator("body").innerText();
  ok("餐卡显示「主食」行", cardText.includes("主食"));
  ok("餐卡显示「汤品」行", cardText.includes("汤品"));
  await shot(mp, "m4-mealcard-rows.png");

  // 保存 → 等「未保存」标记消失（比抓 toast 稳）
  await mp.locator('button:has-text("保存")').first().click();
  await mp
    .locator("text=未保存")
    .first()
    .waitFor({ state: "detached", timeout: 15000 })
    .catch(() => {});
  ok("保存后「未保存」标记消失", !(await mp.locator("body").innerText()).includes("未保存"));
  await shot(mp, "m5-saved.png");

  // 刷新回读（真落库才算数）
  await mp.reload({ waitUntil: "networkidle" });
  await mp.locator('button:has-text("保存")').first().waitFor({ timeout: 20000 });
  await mp.waitForTimeout(1200);
  const reloaded = await mp.locator("body").innerText();
  ok("刷新后仍记得「包子」", reloaded.includes("包子"));
  ok("刷新后仍记得「豆浆」", reloaded.includes("豆浆"));
  await shot(mp, "m6-reload.png");

  // ---------------- 菜品库 ----------------
  console.log("\n== 菜品库 ==");
  await mp.locator('button:has-text("菜品库")').first().click();
  await mp.waitForTimeout(1200);
  const libText = await mp.locator("body").innerText();
  ok("菜品库有二级分类筛选", /主食/.test(libText) && /汤品/.test(libText));
  await shot(mp, "m7-library.png");

  // 筛「汤品」
  await mp.locator('button:has-text("汤品")').first().click();
  await mp.waitForTimeout(800);
  const soupText = await mp.locator("body").innerText();
  ok("筛选汤品后仍有豆浆", soupText.includes("豆浆"));
  ok("筛选汤品后不含回锅肉", !soupText.includes("回锅肉"));
  await shot(mp, "m8-library-soup.png");

  // 回到「全部」，否则新加的素菜会被「汤品」筛选挡住
  await mp.locator('button:has-text("全部")').first().click();
  await mp.waitForTimeout(600);

  // 新增菜品时能选分类（菜品库里的按钮是「添加」，点菜页才是「+ 添加」）
  await mp.locator('input[placeholder*="加一道"]').fill(`清炒时蔬${STAMP}`);
  await mp.waitForTimeout(300);
  const addText = await mp.locator("body").innerText();
  ok("新增区有「加到」分类选择", /加到/.test(addText) && /素菜/.test(addText));
  await shot(mp, "m9-add-dish.png");

  // 真的加一道素菜进去
  await mp.locator('button:has-text("素菜")').last().click();
  await mp.waitForTimeout(200);
  await mp.locator('button:has-text("添加")').first().click();
  await mp.waitForTimeout(1500);
  const afterAdd = await mp.locator("body").innerText();
  ok("新增的素菜出现在库里", afterAdd.includes(`清炒时蔬${STAMP}`));
  await shot(mp, "m10-dish-added.png");

  await mobile.close();

  // ---------------- 桌面 ----------------
  console.log("\n== 桌面视口 1440x900 ==");
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const dp = await desktop.newPage();
  await ensureLogin(dp);
  const dText = await dp.locator("body").innerText();
  ok(
    "桌面端三列餐卡都在",
    dText.includes("早餐") && dText.includes("中餐") && dText.includes("晚餐"),
  );
  await shot(dp, "d1-planner.png");

  await dp.locator('button:has-text("菜品库")').first().click();
  await dp.waitForTimeout(1200);
  await shot(dp, "d2-library.png");
  await desktop.close();

  console.log(`\n控制台错误：${consoleErrors.length ? consoleErrors.slice(0, 5).join(" | ") : "无"}`);
} finally {
  await browser.close();
}

console.log(`\n结果：${pass} 通过，${fails.length} 失败`);
if (fails.length) {
  for (const f of fails) console.log(`  - ${f.name} ${f.detail}`);
  process.exit(1);
}
