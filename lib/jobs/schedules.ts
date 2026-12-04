import { getEvent, reviseEventSchedule } from "../db";
import { fromNewYork } from "../time";
import { fetchText } from "./http";
import { parseBlsSchedule } from "./parse";

const PAGES = [
  { kind: "cpi", url: "https://www.bls.gov/schedule/news_release/cpi.htm" },
  { kind: "nfp", url: "https://www.bls.gov/schedule/news_release/empsit.htm" },
];

export async function refreshOfficialSchedules(log: string[]): Promise<void> {
  for (const page of PAGES) {
    const response = await fetchText(page.url);
    if (!response.ok) {
      log.push(`${page.kind} 日程页没有打开（HTTP ${response.status}）。库里的日期保持不变。`);
      continue;
    }
    const pairs = parseBlsSchedule(response.body);
    if (pairs.length < 8) {
      log.push(`${page.kind} 页面打开了，但没有解析出足够的发布日（${pairs.length} 条）。不改已有日期。`);
      continue;
    }
    let changes = 0;
    for (const pair of pairs) {
      const event = getEvent(`${page.kind}-ref-${pair.ref}`);
      if (!event || !event.usDate || event.usDate === pair.release) continue;
      const bj = fromNewYork(pair.release, "08:30");
      reviseEventSchedule({
        eventId: event.id,
        summary: "官方日程页上的发布日和库里的不一致，已改到新的日期。旧日期留在这条订正里。",
        beforeText: `${event.usDate} 美东 08:30`,
        afterText: `${pair.release} 美东 08:30`,
        sourceUrl: page.url,
        beijingDate: bj.date,
        beijingTime: bj.time,
        usDate: pair.release,
        usTime: "08:30",
      });
      changes += 1;
      log.push(`${event.title} 的发布日从 ${event.usDate} 改为 ${pair.release}。`);
    }
    if (changes === 0) log.push(`${page.kind} 日程与库内发布日一致，没有改日期。`);
  }
  log.push("清算事件本轮不新增：要同时有可核对的清算记录，以及比特币 1 小时波动达到 3%。两项都没有在本轮写下来。");
}
