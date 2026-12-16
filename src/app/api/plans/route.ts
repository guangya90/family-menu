import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { guard, bad } from "@/lib/api";
import { CATEGORIES, isCategory, isValidDate, type Category } from "@/lib/types";

export const runtime = "nodejs";

/**
 * GET /api/plans?date=YYYY-MM-DD
 *   → 当前成员这一天已选的内容
 * GET /api/plans?month=YYYY-MM
 *   → 这个月哪些天有安排（日历打点用）
 */
export async function GET(req: Request) {
  const g = await guard();
  if (!g.ok) return g.res;

  const url = new URL(req.url);
  const date = url.searchParams.get("date");
  const month = url.searchParams.get("month");

  if (month) {
    if (!/^\d{4}-\d{2}$/.test(month)) return bad("month 格式应为 YYYY-MM");
    const { rows } = await query<{ d: string; categories: string }>(
      `SELECT to_char(p.plan_date, 'YYYY-MM-DD') AS d,
              string_agg(DISTINCT p.category, ',' ORDER BY p.category) AS categories
         FROM meal_plans p
         JOIN meal_plan_items i ON i.plan_id = p.id
        WHERE p.member_id = $1 AND to_char(p.plan_date, 'YYYY-MM') = $2
        GROUP BY p.plan_date`,
      [g.session.memberId, month],
    );
    return NextResponse.json({ days: rows });
  }

  if (!date || !isValidDate(date)) return bad("date 格式应为 YYYY-MM-DD");

  const { rows } = await query<{
    category: Category;
    note: string;
    dish_id: number | null;
    dish_name: string | null;
    kind: string | null;
    course: string | null;
  }>(
    `SELECT p.category, p.note, d.id AS dish_id, d.name AS dish_name, d.kind, d.course
       FROM meal_plans p
       LEFT JOIN meal_plan_items i ON i.plan_id = p.id
       LEFT JOIN dishes d ON d.id = i.dish_id
      WHERE p.member_id = $1 AND p.plan_date = $2
      ORDER BY p.category, d.kind DESC, d.course, d.name`,
    [g.session.memberId, date],
  );

  const plans: Record<string, { note: string; dishIds: number[] }> = {};
  for (const r of rows) {
    if (!plans[r.category]) plans[r.category] = { note: r.note, dishIds: [] };
    if (r.dish_id !== null) plans[r.category].dishIds.push(r.dish_id);
  }

  return NextResponse.json({ date, plans });
}

/**
 * PUT /api/plans
 * body: { date, plans: { breakfast?: {dishIds, note}, lunch?, dinner? } }
 * 语义 = 整体覆盖这一天；没传的餐次视为清空。
 */
export async function PUT(req: Request) {
  const g = await guard();
  if (!g.ok) return g.res;

  const body = (await req.json().catch(() => ({}))) as {
    date?: string;
    plans?: Record<string, { dishIds?: unknown; note?: string }>;
  };

  const date = body.date ?? "";
  if (!isValidDate(date)) return bad("date 格式应为 YYYY-MM-DD");

  const input = body.plans ?? {};
  const memberId = g.session.memberId;

  // 校验每餐的菜品都属于对应餐次，防止前端传错
  const clean: Record<string, { dishIds: number[]; note: string }> = {};
  for (const cat of CATEGORIES) {
    const entry = input[cat];
    if (!entry) continue;
    const ids = Array.isArray(entry.dishIds)
      ? Array.from(new Set(entry.dishIds.map(Number).filter((n) => Number.isInteger(n))))
      : [];
    if (ids.length === 0 && !(entry.note ?? "").trim()) continue;

    if (ids.length > 0) {
      const { rows } = await query<{ id: number }>(
        `SELECT id FROM dishes WHERE id = ANY($1::int[]) AND category = $2`,
        [ids, cat],
      );
      const allowed = new Set(rows.map((r) => r.id));
      const filtered = ids.filter((id) => allowed.has(id));
      if (filtered.length !== ids.length) {
        return bad(`${cat} 里有不属于该餐次的菜`);
      }
    }
    clean[cat] = { dishIds: ids, note: (entry.note ?? "").trim().slice(0, 200) };
  }

  // 清空这一天
  await query("DELETE FROM meal_plans WHERE member_id = $1 AND plan_date = $2", [memberId, date]);

  for (const [cat, val] of Object.entries(clean)) {
    if (!isCategory(cat)) continue;
    if (val.dishIds.length === 0 && !val.note) continue;

    const plan = await query<{ id: number }>(
      `INSERT INTO meal_plans (member_id, plan_date, category, note)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [memberId, date, cat, val.note],
    );
    const planId = plan.rows[0]?.id;
    if (!planId) continue;

    if (val.dishIds.length > 0) {
      const values = val.dishIds.map((_, i) => `($1, $${i + 2})`).join(", ");
      await query(
        `INSERT INTO meal_plan_items (plan_id, dish_id) VALUES ${values} ON CONFLICT DO NOTHING`,
        [planId, ...val.dishIds],
      );
    }
  }

  return NextResponse.json({ ok: true, saved: Object.keys(clean).length });
}
