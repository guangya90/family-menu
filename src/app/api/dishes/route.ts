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

/** GET /api/dishes → 全部菜品（默认不含已归档） */
export async function GET(req: Request) {
  const g = await guard();
  if (!g.ok) return g.res;

  const url = new URL(req.url);
  const includeArchived = url.searchParams.get("archived") === "1";
  const { rows } = await query<DishRow>(
    `SELECT id, name, category, kind, course, note, archived
       FROM dishes
      ${includeArchived ? "" : "WHERE archived = FALSE"}
      ORDER BY category, kind, course, name`,
  );
  return NextResponse.json({ dishes: rows });
}

/** POST /api/dishes → 新增菜品 */
export async function POST(req: Request) {
  const g = await guard();
  if (!g.ok) return g.res;

  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    category?: unknown;
    kind?: unknown;
    course?: unknown;
    note?: string;
  };
  const name = (body.name ?? "").trim();
  if (!name) return bad("菜名不能为空");
  if (name.length > 30) return bad("菜名太长（最多 30 字）");
  if (!isCategory(body.category)) return bad("餐次不合法");
  if (!isKind(body.kind)) return bad("品类不合法");
  // 甜点不参与二级分类；菜品给了非法值就按未分类存
  const course: CourseValue =
    body.kind === "dessert" ? "" : isCourse(body.course) ? body.course : "";
  const note = (body.note ?? "").trim();

  const exists = await one<{ id: number }>(
    `SELECT id FROM dishes WHERE name = $1 AND category = $2 AND kind = $3`,
    [name, body.category, body.kind],
  );
  if (exists) {
    // 之前归档过的，重新启用；顺手把分类改成这次选的
    const revived = await one<DishRow>(
      `UPDATE dishes SET archived = FALSE, note = $2, course = $3 WHERE id = $1
       RETURNING id, name, category, kind, course, note, archived`,
      [exists.id, note, course],
    );
    return NextResponse.json({ dish: revived, revived: true });
  }

  const dish = await one<DishRow>(
    `INSERT INTO dishes (name, category, kind, course, note) VALUES ($1, $2, $3, $4, $5)
     RETURNING id, name, category, kind, course, note, archived`,
    [name, body.category, body.kind, course, note],
  );
  return NextResponse.json({ dish: dish && { ...dish, course: courseOf(dish.kind, dish.course) } });
}
