import { NextResponse } from "next/server";
import { dataDir, getDb } from "@/lib/db";

export async function GET() {
  const count = getDb().prepare("SELECT COUNT(*) AS n FROM events").get() as { n: number };
  return NextResponse.json({ ok: true, dataDir: dataDir(), events: count.n });
}
