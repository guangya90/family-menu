import { query } from "./db";
import { CATEGORIES, CATEGORY_LABEL, COURSES, COURSE_LABEL, type Category, type CourseValue } from "./types";

export interface PlanItem {
  name: string;
  course: CourseValue;
  /** 甜点单独成行，不混进「未分类」 */
  dessert?: boolean;
}

export interface DayPlanRow {
  category: Category;
  note: string;
  items: PlanItem[];
}

/**
 * 按二级分类分组，顺序固定：主食 → 素菜 → 荤菜 → 汤品 → 未分类 → 甜点。
 *
 * 甜点必须排在最后并且单独一行：甜点的 course 恒为空串，
 * 早先直接丢进「未分类」会让推送文案出现「未分类：豆沙包」这种读起来像出错的描述。
 */
function groupItems(items: PlanItem[]): Array<{ course: CourseValue; label: string; names: string[] }> {
  const buckets = COURSES.map((c) => ({
    course: c as CourseValue,
    label: COURSE_LABEL[c] as string,
    names: [] as string[],
  }));
  const loose = { course: "" as CourseValue, label: "未分类", names: [] as string[] };
  const dessert = { course: "" as CourseValue, label: "甜点", names: [] as string[] };

  for (const it of items) {
    if (it.dessert) {
      dessert.names.push(it.name);
      continue;
    }
    const hit = buckets.find((b) => b.course === it.course);
    (hit ?? loose).names.push(it.name);
  }

  const out = buckets.filter((b) => b.names.length > 0);
  if (loose.names.length > 0) out.push(loose);
  if (dessert.names.length > 0) out.push(dessert);
  return out;
}

/** 读某成员某一天的点餐结果 */
export async function loadDay(memberId: number, date: string) {
  const { rows } = await query<{
    category: Category;
    note: string;
    dish_name: string | null;
    kind: string | null;
    course: string | null;
  }>(
    `SELECT p.category, p.note, d.name AS dish_name, d.kind, d.course
       FROM meal_plans p
       LEFT JOIN meal_plan_items i ON i.plan_id = p.id
       LEFT JOIN dishes d ON d.id = i.dish_id
      WHERE p.member_id = $1 AND p.plan_date = $2
      ORDER BY p.category, d.kind DESC, d.course, d.name`,
    [memberId, date],
  );

  const map = new Map<Category, DayPlanRow>();
  for (const r of rows) {
    if (!map.has(r.category)) {
      map.set(r.category, { category: r.category, note: r.note, items: [] });
    }
    if (r.dish_name) {
      // 甜点恒为 ""，不参与二级分类，用 dessert 标记让它单独成行
      const isDessert = r.kind === "dessert";
      const course: CourseValue = isDessert ? "" : ((r.course ?? "") as CourseValue);
      map.get(r.category)!.items.push({ name: r.dish_name, course, dessert: isDessert });
    }
  }
  return map;
}

/**
 * 把一天的点餐写成人类可读的推送文本。
 *
 * 一餐里跨了多个二级分类时分行写（主食/荤菜/素菜/汤品/甜点），
 * 只有一类时就压成一行，免得手机上占一屏。
 */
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
    const rows = renderMealLines(plan.items);
    if (rows.length === 1) {
      lines.push(`**${CATEGORY_LABEL[cat]}**：${rows[0]}`);
    } else {
      lines.push(`**${CATEGORY_LABEL[cat]}**`);
      for (const row of rows) lines.push(`- ${row}`);
    }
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

/**
 * 把一餐的菜压成一行（只有一类）或分行（跨类）。
 * 推送和全家汇总共用，避免两处文案长得不一样。
 */
export function renderMealLines(items: PlanItem[]): string[] {
  const groups = groupItems(items);
  if (groups.length === 0) return [];
  if (groups.length === 1) return [groups[0].names.join("、")];
  return groups.map((g) => `${g.label}：${g.names.join("、")}`);
}

/** 全家人某一天的汇总（发送时可选） */
export async function loadDayForAll(date: string) {
  const { rows } = await query<{
    member_name: string;
    category: Category;
    dish_name: string | null;
    kind: string | null;
    course: string | null;
  }>(
    `SELECT m.name AS member_name, p.category, d.name AS dish_name, d.kind, d.course
       FROM meal_plans p
       JOIN members m ON m.id = p.member_id
       LEFT JOIN meal_plan_items i ON i.plan_id = p.id
       LEFT JOIN dishes d ON d.id = i.dish_id
      WHERE p.plan_date = $1
      ORDER BY m.name, p.category, d.kind DESC, d.course, d.name`,
    [date],
  );

  const byMember = new Map<string, Map<Category, PlanItem[]>>();
  for (const r of rows) {
    if (!byMember.has(r.member_name)) byMember.set(r.member_name, new Map());
    const meals = byMember.get(r.member_name)!;
    if (!meals.has(r.category)) meals.set(r.category, []);
    if (r.dish_name) {
      const isDessert = r.kind === "dessert";
      const course: CourseValue = isDessert ? "" : ((r.course ?? "") as CourseValue);
      meals.get(r.category)!.push({ name: r.dish_name, course, dessert: isDessert });
    }
  }
  return byMember;
}
