// 定位「点完菜点确定，餐卡没更新」的原因
import { chromium } from "playwright-core";

const BASE = "http://127.0.0.1:3123";
const CHROME = `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe`;
const MEMBER = `排查${String(Date.now() % 100000)}`;

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on("console", (m) => console.log("  [console]", m.type(), m.text().slice(0, 160)));
page.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));

await page.goto(BASE, { waitUntil: "networkidle" });
if ((await page.locator('input[placeholder*="妈妈"]').count()) === 0) {
  await page.locator('button:has-text("新建成员")').first().click();
}
await page.locator('input[placeholder*="妈妈"]').fill(MEMBER);
await page.locator('input[inputmode="numeric"]').fill("1234");
await page.locator('button[type="submit"]').click();
await page.locator('button:has-text("保存")').first().waitFor({ timeout: 25000 });
await page.waitForTimeout(800);

// 打开早餐
await page.locator('button:has-text("+ 添加")').first().click();
await page.waitForTimeout(700);

await page.locator('button:has-text("包子")').first().click();
await page.waitForTimeout(400);
console.log("选包子后 底部计数:", (await page.locator("text=/已选 \\d+ 道/").first().innerText().catch(() => "?")));

await page.locator('button:has-text("豆浆")').first().click();
await page.waitForTimeout(400);
console.log("选豆浆后 底部计数:", (await page.locator("text=/已选 \\d+ 道/").first().innerText().catch(() => "?")));

const confirmBtns = await page.locator('button:has-text("确定")').all();
console.log("页面上的「确定」按钮数量:", confirmBtns.length);
for (const [i, b] of confirmBtns.entries()) {
  console.log(`  #${i} text=${(await b.innerText()).trim()} visible=${await b.isVisible()}`);
}

await confirmBtns[confirmBtns.length - 1].click();
await page.waitForTimeout(900);

const body = await page.locator("body").innerText();
console.log("餐卡是否显示包子:", body.includes("包子"));
console.log("餐卡是否显示主食:", body.includes("主食"));
console.log("底部状态:", (await page.locator("text=/已选 \\d+ 道|还没选菜/").first().innerText().catch(() => "?")));

await page.screenshot({ path: "shots/course/debug-after-confirm.png", fullPage: true });

await browser.close();
