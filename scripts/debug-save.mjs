// 排查「点了保存，未保存标记还在」
import { chromium } from "playwright-core";

const BASE = "http://127.0.0.1:3123";
const CHROME = `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe`;
const MEMBER = `存排查${String(Date.now() % 100000)}`;

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));
page.on("response", async (r) => {
  if (r.url().includes("/api/plans")) {
    console.log("  [net]", r.request().method(), r.url().split("/api")[1], r.status());
  }
});

await page.goto(BASE, { waitUntil: "networkidle" });
if ((await page.locator('input[placeholder*="妈妈"]').count()) === 0) {
  await page.locator('button:has-text("新建成员")').first().click();
}
await page.locator('input[placeholder*="妈妈"]').fill(MEMBER);
await page.locator('input[inputmode="numeric"]').fill("1234");
await page.locator('button[type="submit"]').click();
await page.locator('button:has-text("保存")').first().waitFor({ timeout: 25000 });
await page.waitForTimeout(1000);

await page.locator('button:has-text("+ 添加")').first().click();
await page.waitForTimeout(600);
await page.locator('button:has-text("包子")').first().click();
await page.waitForTimeout(300);
await page.locator('button:has-text("确定")').first().click();
await page.waitForTimeout(600);

const bottom = () => page.locator("text=/已选 \\d+ 道|还没选菜/").first().innerText().catch(() => "?");
console.log("选完后:", await bottom());

const saveBtn = page.locator('button:has-text("保存")').first();
console.log("保存按钮 disabled:", await saveBtn.isDisabled());
await saveBtn.click();
await page.waitForTimeout(2500);
console.log("保存后:", await bottom());

const toastText = await page.locator("text=/已保存|保存失败|网络出错/").count();
console.log("toast 存在:", toastText);

await page.screenshot({ path: "shots/course/debug-save.png", fullPage: true });
await browser.close();
