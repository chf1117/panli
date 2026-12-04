import { DateTime } from "luxon";
import { appendRelease, listEvents, listReleases } from "../db";
import { NEW_YORK, isoNow } from "../time";
import { fetchText } from "./http";
import { parseFedStatement, parseKalshiSettledFed } from "./parse";

const KALSHI_SETTLED =
  "https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=KXFEDDECISION&status=settled&with_nested_markets=true";

function officialUrl(usDate: string): string {
  return `https://www.federalreserve.gov/newsevents/pressreleases/monetary${usDate.replace(/-/g, "")}a.htm`;
}

function usDateOf(iso: string): string {
  return DateTime.fromISO(iso, { zone: "utc" }).setZone(NEW_YORK).toISODate() ?? "";
}

function matchesDecision(action: "hold" | "hike" | "cut", basisPoints: number | null, yesKey: string): boolean {
  if (action === "hold") return yesKey === "H0";
  if (action === "hike" && basisPoints === 25) return yesKey === "H25";
  if (action === "hike" && (basisPoints ?? 0) > 25) return yesKey === "H26";
  if (action === "cut" && basisPoints === 25) return yesKey === "C25";
  if (action === "cut" && (basisPoints ?? 0) > 25) return yesKey === "C26";
  return false;
}

export async function collectFedDecisions(log: string[]): Promise<void> {
  const today = isoNow().slice(0, 10);
  const events = listEvents().filter((event) => event.id.startsWith("fomc-") && event.usDate && event.usDate < today);
  const kalshi = await fetchText(KALSHI_SETTLED, { accept: "application/json" });
  let settled: ReturnType<typeof parseKalshiSettledFed> = [];
  if (!kalshi.ok) {
    log.push(`Kalshi 已结算合约没有拿到（HTTP ${kalshi.status}）。已过会议的核对只依据美联储声明。`);
  } else {
    try {
      settled = parseKalshiSettledFed(JSON.parse(kalshi.body) as unknown);
    } catch {
      log.push("Kalshi 已结算合约返回了，但不是可解析的 JSON。已过会议的核对只依据美联储声明。");
    }
  }

  let written = 0;
  for (const event of events) {
    const usDate = event.usDate as string;
    const url = officialUrl(usDate);
    const page = await fetchText(url);
    if (!page.ok) {
      log.push(`${event.id} 的美联储声明没有打开（HTTP ${page.status}）。${url}`);
      continue;
    }
    const decision = parseFedStatement(page.body);
    if (!decision) {
      log.push(`${event.id} 打开了美联储声明，但没有解析出利率决定。不写入。${url}`);
      continue;
    }
    let summary = "摘自美联储公开的议息声明。";
    if (decision.dissentText) summary += `投票反对的委员：${decision.dissentText}。`;
    const meeting = settled.find((item) => usDateOf(item.endDate) === usDate);
    if (meeting) {
      if (matchesDecision(decision.action, decision.basisPoints, meeting.yesKey)) {
        summary += `Kalshi 已结算合约与此一致（${meeting.yesLabel}）。`;
      } else {
        log.push(
          `${event.id} 美联储声明是「${decision.valueText}」，Kalshi 已结算结果是 ${meeting.yesLabel}。两者不一致，不以 Kalshi 覆盖声明，只留下源差异。`,
        );
        summary += `Kalshi 已结算合约显示 ${meeting.yesLabel}，与声明不一致，这里以美联储声明为准。`;
      }
    }
    const last = listReleases(event.id).at(-1);
    if (last && last.valueText === decision.valueText) {
      log.push(`利率决定没有变化：${event.id} ${decision.valueText}`);
      continue;
    }
    appendRelease({ eventId: event.id, summary, valueText: decision.valueText, sourceUrl: url });
    written += 1;
    log.push(`已追加利率决定：${event.id} ${decision.valueText}`);
  }
  log.push(`已过的美联储会议，本轮新写入决定 ${written} 条。来源是美联储公开声明。`);
}
