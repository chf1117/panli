import { CalendarBoard } from "@/components/calendar-board";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ m?: string; d?: string; c?: string }>;
}) {
  const query = await searchParams;
  return <CalendarBoard query={query} />;
}
