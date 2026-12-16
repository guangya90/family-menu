import { NextResponse } from "next/server";
import { getSession, type Session } from "./session";
import { ensureSchema } from "./migrate";

export const runtime = "nodejs";

export async function guard(): Promise<
  { ok: true; session: Session } | { ok: false; res: NextResponse }
> {
  await ensureSchema();
  const session = await getSession();
  if (!session) {
    return {
      ok: false,
      res: NextResponse.json({ error: "请先登录" }, { status: 401 }),
    };
  }
  return { ok: true, session };
}

export function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
