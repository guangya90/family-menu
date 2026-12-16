import { query } from "@/lib/db";
import { ensureSchema } from "@/lib/migrate";
import { getSession } from "@/lib/session";
import Login from "@/components/Login";
import AppShell from "@/components/AppShell";
import type { Dish } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Home() {
  await ensureSchema();

  const session = await getSession();

  if (!session) {
    const { rows } = await query<{ name: string }>(
      "SELECT name FROM members ORDER BY created_at",
    );
    return <Login members={rows.map((r) => r.name)} />;
  }

  const { rows } = await query<Dish>(
    `SELECT id, name, category, kind, course, note, archived
       FROM dishes WHERE archived = FALSE
      ORDER BY category, kind, course, name`,
  );

  return <AppShell dishes={rows} memberName={session.name} />;
}
