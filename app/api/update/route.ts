import { NextResponse } from "next/server";
import { runJob, type JobName } from "@/lib/jobs/run";

export async function POST(request: Request) {
  const expected = process.env.UPDATE_TOKEN;
  if (expected && request.headers.get("x-update-token") !== expected) {
    return NextResponse.json({ ok: false, error: "更新口令不对。" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as { job?: string } | null;
  const job = body?.job;
  if (job !== "macro" && job !== "earnings" && job !== "all") {
    return NextResponse.json({ ok: false, error: "请选择宏观、财报或全部。" }, { status: 400 });
  }
  try {
    const result = await runJob(job as JobName, "manual");
    return NextResponse.json(result, { status: result.ok ? 200 : 500 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "更新失败";
    return NextResponse.json({ ok: false, error: message }, { status: 409 });
  }
}
