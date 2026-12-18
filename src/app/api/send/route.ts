import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { guard, bad } from "@/lib/api";
import { loadDay, loadDayForAll, renderMealLines, renderMessage } from "@/lib/plans";
import { pushAll } from "@/lib/push";
import { CATEGORIES, CATEGORY_LABEL, isValidDate } from "@/lib/types";

export const runtime = "nodejs";

/**
 * POST /api/send
 * body: { date, scope?: "me" | "family", dryRun?: boolean }
 *
 * dryRun 只生成文案不真的推，用来在界面上先看「发出去长什么样」，
 * 也方便自测（不打扰家人）。
 */
export async function POST(req: Request) {
  const g = await guard();
  if (!g.ok) return g.res;

  const body = (await req.json().catch(() => ({}))) as {
    date?: string;
    scope?: "me" | "family";
    dryRun?: boolean;
  };
  const date = body.date ?? "";
  if (!isValidDate(date)) return bad("date 格式应为 YYYY-MM-DD");

  const scope = body.scope === "family" ? "family" : "me";

  let subject: string;
  let text: string;

  if (scope === "family") {
    const byMember = await loadDayForAll(date);
    if (byMember.size === 0) return bad("这一天还没有任何人的点菜记录");

    const lines: string[] = [`### 🍽️ 全家点菜 · ${date}`, ""];
    for (const [name, meals] of byMember) {
      lines.push(`**${name}**`);
      for (const cat of CATEGORIES) {
        const items = meals.get(cat) ?? [];
        if (items.length === 0) {
          lines.push(`- ${CATEGORY_LABEL[cat]}：未选择`);
          continue;
        }
        const rows = renderMealLines(items);
        // 只有一类时跟餐次名同一行，跨类时另起子行，保持和单人推送一致的排版
        if (rows.length === 1) {
          lines.push(`- ${CATEGORY_LABEL[cat]}：${rows[0]}`);
        } else {
          lines.push(`- ${CATEGORY_LABEL[cat]}`);
          for (const row of rows) lines.push(`  - ${row}`);
        }
      }
      lines.push("");
    }
    subject = `全家点菜 ${date}`;
    text = lines.join("\n");
  } else {
    const day = await loadDay(g.session.memberId, date);
    if (day.size === 0) return bad("这一天还没选菜，先在日历里勾几道吧");
    const rendered = renderMessage({
      memberName: g.session.name,
      date,
      plans: [...day.values()],
    });
    subject = rendered.subject;
    text = rendered.text;
  }

  const dryRun = body.dryRun === true;

  if (dryRun) {
    return NextResponse.json({ ok: true, outcomes: [], preview: text, dryRun: true });
  }

  const outcomes = await pushAll(text, subject);
  const anyOk = outcomes.some((o) => o.ok);

  for (const o of outcomes) {
    await query(
      `INSERT INTO push_logs (member_id, plan_date, channel, status, detail)
       VALUES ($1, $2, $3, $4, $5)`,
      [g.session.memberId, date, o.channel, o.ok ? "ok" : "failed", o.detail.slice(0, 500)],
    );
  }

  return NextResponse.json(
    { ok: anyOk, outcomes, preview: text },
    { status: anyOk ? 200 : 502 },
  );
}
