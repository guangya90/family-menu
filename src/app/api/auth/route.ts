import { NextResponse } from "next/server";
import { one, query } from "@/lib/db";
import { ensureSchema } from "@/lib/migrate";
import { hashPin, verifyPin, setSession } from "@/lib/session";
import { bad } from "@/lib/api";

export const runtime = "nodejs";

interface MemberRow {
  id: number;
  name: string;
  pin: string;
}

/**
 * POST /api/auth
 * body: { action: "login" | "register" | "logout", name?, pin? }
 */
export async function POST(req: Request) {
  await ensureSchema();
  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    name?: string;
    pin?: string;
  };

  if (body.action === "logout") {
    const { clearSession } = await import("@/lib/session");
    await clearSession();
    return NextResponse.json({ ok: true });
  }

  const name = (body.name ?? "").trim();
  const pin = (body.pin ?? "").trim();

  if (!name) return bad("请输入姓名");
  if (!/^\d{4}$/.test(pin)) return bad("PIN 必须是 4 位数字");
  if (name.length > 20) return bad("姓名太长");

  if (body.action === "register") {
    const exists = await one<{ id: number }>("SELECT id FROM members WHERE name = $1", [name]);
    if (exists) return bad("这个名字已经有人用了，换一个或直接登录");
    const row = await one<MemberRow>(
      "INSERT INTO members (name, pin) VALUES ($1, $2) RETURNING id, name, pin",
      [name, hashPin(pin)],
    );
    if (!row) return bad("创建失败", 500);
    await setSession({ memberId: row.id, name: row.name });
    return NextResponse.json({ ok: true, name: row.name });
  }

  // login
  const row = await one<MemberRow>("SELECT id, name, pin FROM members WHERE name = $1", [name]);
  if (!row) return bad("没有这个名字，先「新建成员」");
  if (!verifyPin(pin, row.pin)) return bad("PIN 不对");
  await setSession({ memberId: row.id, name: row.name });
  return NextResponse.json({ ok: true, name: row.name });
}

/** GET /api/auth → 当前登录状态 + 成员列表（登录页用） */
export async function GET() {
  await ensureSchema();
  const { getSession } = await import("@/lib/session");
  const session = await getSession();
  const { rows } = await query<{ name: string }>("SELECT name FROM members ORDER BY name");
  return NextResponse.json({
    session,
    members: rows.map((r) => r.name),
  });
}
