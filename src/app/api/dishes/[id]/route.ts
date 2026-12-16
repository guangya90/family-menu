import { NextResponse } from "next/server";
import { one, query } from "@/lib/db";
import { guard, bad } from "@/lib/api";
import {
  courseOf,
  isCategory,
  isCourse,
  isKind,
  type Category,
  type CourseValue,
  type Kind,
} from "@/lib/types";

export const runtime = "nodejs";

interface DishRow {
  id: number;
  name: string;
  category: Category;
  kind: Kind;
  course: CourseValue;
  note: string;
  archived: boolean;
}

/**
 * PATCH /api/dishes/[id] → 改名 / 改备注 / 换餐次品类分类 / 归档恢复
 * DELETE /api/dishes/[id] → 真删除（已被点餐引用的会级联删掉对应条目）
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard();
  if (!g.ok) return g.res;

  const { id } = await ctx.params;
  const dishId = Number(id);
  if (!Number.isInteger(dishId)) return bad("id 不合法");

  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    category?: unknown;
    kind?: unknown;
    course?: unknown;
    note?: string;
    archived?: boolean;
  };

  const current = await one<DishRow>(
    "SELECT id, name, category, kind, course, note, archived FROM dishes WHERE id = $1",
    [dishId],
  );
  if (!current) return bad("菜品不存在", 404);

  const name = body.name !== undefined ? body.name.trim() : current.name;
  if (!name) return bad("菜名不能为空");
  if (name.length > 30) return bad("菜名太长（最多 30 字）");

  const category = isCategory(body.category) ? body.category : current.category;
  const kind = isKind(body.kind) ? body.kind : current.kind;
  // 改成甜点就清空分类；改成菜品时，没传 course 就保留原值
  const course: CourseValue =
    kind === "dessert"
      ? ""
      : body.course === undefined
        ? courseOf(current.kind, current.course)
        : isCourse(body.course)
          ? body.course
          : "";
  const note = body.note !== undefined ? body.note.trim() : current.note;
  const archived = typeof body.archived === "boolean" ? body.archived : current.archived;

  const dup = await one<{ id: number }>(
    `SELECT id FROM dishes WHERE name = $1 AND category = $2 AND kind = $3 AND id <> $4`,
    [name, category, kind, dishId],
  );
  if (dup) return bad("同餐次下已经有这道菜了");

  const dish = await one<DishRow>(
    `UPDATE dishes SET name = $2, category = $3, kind = $4, course = $5, note = $6,
                       archived = $7
      WHERE id = $1
      RETURNING id, name, category, kind, course, note, archived`,
    [dishId, name, category, kind, course, note, archived],
  );
  return NextResponse.json({ dish });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard();
  if (!g.ok) return g.res;

  const { id } = await ctx.params;
  const dishId = Number(id);
  if (!Number.isInteger(dishId)) return bad("id 不合法");

  const deleted = await one<{ id: number }>(
    "DELETE FROM dishes WHERE id = $1 RETURNING id",
    [dishId],
  );
  if (!deleted) return bad("菜品不存在", 404);

  // 清掉可能残留的孤立餐次（选中的菜全被删了）
  await query(
    `DELETE FROM meal_plans p
      WHERE NOT EXISTS (SELECT 1 FROM meal_plan_items i WHERE i.plan_id = p.id)`,
  );
  return NextResponse.json({ ok: true });
}
