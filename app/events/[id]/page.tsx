import { notFound } from "next/navigation";
import { EventArticle } from "@/components/event-article";
import { getEvent } from "@/lib/db";

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!getEvent(id)) notFound();
  return <EventArticle id={id} />;
}
