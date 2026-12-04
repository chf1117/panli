import { redirect } from "next/navigation";

// 月历已经是首页。旧链接 /calendar?m=&d=&c= 带着参数跳到 /。
export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string; d?: string; c?: string }>;
}) {
  const query = await searchParams;
  const params = new URLSearchParams();
  for (const key of ["m", "d", "c"] as const) {
    const value = query[key];
    if (typeof value === "string" && value) params.set(key, value);
  }
  const qs = params.toString();
  redirect(qs ? `/?${qs}` : "/");
}
