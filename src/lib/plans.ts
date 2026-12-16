import { query } from "./db";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "./types";

export interface DayPlanRow {
  category: Category;
  note: string;
  items: string[];
}

/** 读某成员某一天的点餐结果 */
export async function loadDay(memberId: number, date: string) {
  const { rows } = await query<{
    category: Category;
    note: string;
    dish_name: string | null;
    kind: string | null;
  }>(
    `SELECT p.category, p.note, d.name AS dish_name, d.kind
       FROM meal_plans p
       LEFT JOIN meal_plan_items i ON i.plan_id = p.id
       LEFT JOIN dishes d ON d.id = i.dish_id
      WHERE p.member_id = $1 AND p.plan_date = $2
      ORDER BY p.category, d.kind DESC, d.name`,
    [memberId, date],
  );

  const map = new Map<Category, DayPlanRow>();
  for (const r of rows) {
    if (!map.has(r.category)) {
      map.set(r.category, { category: r.category, note: r.note, items: [] });
    }
    if (r.dish_name) map.get(r.category)!.items.push(r.dish_name);
  }
  return map;
}

/** 把一天的点餐写成人类可读的推送文本 */
export function renderMessage(params: {
  memberName: string;
  date: string;
  plans: DayPlanRow[];
}): { subject: string; text: string } {
  const { memberName, date, plans } = params;
  const byCat = new Map(plans.map((p) => [p.category, p]));
  const lines: string[] = [];
  lines.push(`### 🍽️ ${memberName} 的点菜 · ${date}`);
  lines.push("");

  let hasAny = false;
  for (const cat of CATEGORIES) {
    const plan = byCat.get(cat);
    if (!plan || plan.items.length === 0) {
      lines.push(`**${CATEGORY_LABEL[cat]}**：未选择`);
      continue;
    }
    hasAny = true;
    lines.push(`**${CATEGORY_LABEL[cat]}**：${plan.items.join("、")}`);
    if (plan.note.trim()) lines.push(`> 备注：${plan.note.trim()}`);
  }

  if (!hasAny) {
    lines.push("");
    lines.push("_这一餐还没有选任何菜，先回网页勾选一下吧。_");
  } else {
    lines.push("");
    lines.push(`共 ${plans.reduce((n, p) => n + p.items.length, 0)} 道。`);
  }

  return { subject: `${memberName} 的点菜 ${date}`, text: lines.join("\n") };
}

/** 全家人某一天的汇总（发送时可选） */
export async function loadDayForAll(date: string) {
  const { rows } = await query<{
    member_name: string;
    category: Category;
    dish_name: string | null;
  }>(
    `SELECT m.name AS member_name, p.category, d.name AS dish_name
       FROM meal_plans p
       JOIN members m ON m.id = p.member_id
       LEFT JOIN meal_plan_items i ON i.plan_id = p.id
       LEFT JOIN dishes d ON d.id = i.dish_id
      WHERE p.plan_date = $1
      ORDER BY m.name, p.category, d.name`,
    [date],
  );

  const byMember = new Map<string, Map<Category, string[]>>();
  for (const r of rows) {
    if (!byMember.has(r.member_name)) byMember.set(r.member_name, new Map());
    const meals = byMember.get(r.member_name)!;
    if (!meals.has(r.category)) meals.set(r.category, []);
    if (r.dish_name) meals.get(r.category)!.push(r.dish_name);
  }
  return byMember;
}
