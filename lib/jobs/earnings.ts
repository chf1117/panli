import { DateTime } from "luxon";
import { findEarningsByUsDate, findUndatedEarnings, insertEvent, listWatchlist, reviseEventSchedule, setEventWording } from "../db";
import type { CatalogEvent } from "../types";
import { fromNewYork } from "../time";
import { fetchJson } from "./http";
import { readEarningsEstimate, readEarningsUnix } from "./parse";

/** 雅虎的 quoteSummary 现在要 cookie 和 crumb。两样都是免费公开拿到的，不需要账号。 */
async function yahooSession(): Promise<{ cookie: string; crumb: string } | null> {
  try {
    const first = await fetch("https://fc.yahoo.com", { headers: { "user-agent": "Mozilla/5.0" }, redirect: "manual" });
    const cookie = first.headers
      .getSetCookie()
      .map((line) => line.split(";")[0])
      .join("; ");
    if (!cookie) return null;
    const crumbResponse = await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", { headers: { "user-agent": "Mozilla/5.0", cookie } });
    const crumb = (await crumbResponse.text()).trim();
    if (!crumbResponse.ok || !crumb || crumb.length > 40 || /[<{ ]/.test(crumb)) return null;
    return { cookie, crumb };
  } catch {
    return null;
  }
}

export async function collectEarningsDates(log: string[]): Promise<void> {
  const listed = listWatchlist().filter((item) => item.listing === "listed" && item.trackPrice);
  const session = await yahooSession();
  if (!session) {
    log.push("雅虎行情接口没有给出 cookie 和 crumb，这一轮财报日期不更新，保持原状。");
    return;
  }
  for (const item of listed) {
    const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(item.symbol)}?modules=calendarEvents`;
    const payload = await fetchJson(`${url}&crumb=${encodeURIComponent(session.crumb)}`, { cookie: session.cookie });
    const raw = readEarningsUnix(payload);
    if (raw == null) {
      log.push(`${item.symbol} 财报日期没有解析到，保持未定。`);
      continue;
    }
    if (readEarningsEstimate(payload)) {
      log.push(`${item.symbol} 行情站标注这个财报日期是估算，不是公司确认的，保持未定。`);
      continue;
    }
    const utc = DateTime.fromSeconds(raw, { zone: "UTC" });
    const dateOnly = utc.toFormat("HH:mm") === "00:00";
    const usDate = dateOnly ? (utc.toISODate() as string) : (utc.setZone("America/New_York").toISODate() as string);
    const usTime = dateOnly ? null : utc.setZone("America/New_York").toFormat("HH:mm");
    const eventSummary = `${item.name}（${item.symbol}）财报日来自行情网站日历，不是公司一手公告。共识每股收益不写入。`;
    const notes = dateOnly
      ? "接口只给了日期戳，钟点未记录，因此先放在同一日历日，没有做跨日换算。若与公司公告不一致，以公司公告为准。价格只观察这只股票。"
      : "时刻来自日历接口，已换算为北京时间。若与公司公告不一致，以公司公告为准。价格只观察这只股票。";
    const existing = findEarningsByUsDate(item.symbol, usDate);
    if (existing) {
      if (existing.notes !== notes || existing.summary !== eventSummary) {
        setEventWording(existing.id, eventSummary, notes);
        log.push(`${item.symbol} 在美东 ${usDate} 的财报已经在库里，说明文字已改成采集时的写法。`);
      } else {
        log.push(`${item.symbol} 在美东 ${usDate} 的财报已经在库里。`);
      }
      continue;
    }
    const beijing = usTime ? fromNewYork(usDate, usTime) : { date: usDate, time: null };
    const afterText = usTime ? `美东 ${usDate} ${usTime}` : `美东 ${usDate}，钟点未记录`;
    const placeholder = findUndatedEarnings(item.symbol);
    if (placeholder) {
      reviseEventSchedule({
        eventId: placeholder.id,
        summary: "补上了此前未定的财报日期。",
        beforeText: "日期未定",
        afterText,
        sourceUrl: `https://finance.yahoo.com/quote/${item.symbol}/`,
        beijingDate: beijing.date,
        beijingTime: beijing.time,
        usDate,
        usTime,
        eventSummary,
        sourceName: "Yahoo Finance 财报日历",
        notes,
      });
      log.push(`${item.symbol} 的未定财报已填上 ${afterText}。`);
      continue;
    }
    const created: CatalogEvent = {
      id: `earnings-${item.symbol}-${usDate}`,
      title: `${item.name}财报`,
      category: "earnings",
      importance: "orange",
      beijingDate: beijing.date,
      beijingTime: beijing.time,
      usDate,
      usTime,
      summary: eventSummary,
      expectationKind: "data_consensus",
      marketScope: "stock",
      symbol: item.symbol,
      sourceName: "Yahoo Finance 财报日历",
      sourceUrl: `https://finance.yahoo.com/quote/${item.symbol}/`,
      notes,
      hasMaxPain: false,
      status: "dated",
      provisionalThreshold: false,
    };
    insertEvent(created);
    log.push(`${item.symbol} 新增了一条财报：${afterText}。`);
  }
}
