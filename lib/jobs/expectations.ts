import { DateTime } from "luxon";
import { appendRelease, appendSnapshotIfChanged, listEvents, listReleases } from "../db";
import { NEW_YORK, isoNow } from "../time";
import type { ConsensusLine, EventRecord } from "../types";
import { fetchText } from "./http";
import { collectReleaseComments } from "./comments";
import { collectMaxPain } from "./maxpain";
import { collectBojDecisions } from "./boj";
import { collectFedDecisions } from "./fed";
import {
  parseKalshiFedEvents,
  parsePolymarketBojEvents,
  parseTradingViewCalendar,
  type MarketMeeting,
  type TvCalendarRow,
} from "./parse";

/*
 * 预期来源（2026-12 改）：
 * - 数据共识（CPI / 非农 / PCE）：TradingView 经济日历公开接口。金十数据中心 list_v2 停在 2025 年 9 月，
 *   cdn-rili.jin10.com 在这台机器上 TLS 握手失败，所以不再用金十。
 * - 美联储利率路径：Kalshi 预测市场 KXFEDDECISION 合约（CME FedWatch 接口 401 / 502）。
 * - 日本央行：Polymarket「Bank of Japan Decision in …」合约。
 * 只有发布日（以及参考月份）对上、并且是有限数字时才写入。对不上就不写。
 */

const TV_BASE = "https://economic-calendar.tradingview.com/events";
const TV_HEADERS = { origin: "https://www.tradingview.com", referer: "https://www.tradingview.com/", accept: "application/json" };
const KALSHI_URL = "https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=KXFEDDECISION&status=open&with_nested_markets=true";
const POLY_URL = "https://gamma-api.polymarket.com/public-search?q=Bank%20of%20Japan%20Decision&events_status=active&limit_per_type=20";

type SeriesDef = { title: string; label: string; format: (row: TvCalendarRow, value: number) => string };

function pct(_row: TvCalendarRow, value: number): string {
  return `${value}%`;
}

function jobs(row: TvCalendarRow, value: number): string {
  if (row.scale === "K") return `${Math.round(value * 10) / 100}万人`;
  return `${value}${row.scale}`;
}

const SERIES_BY_PREFIX: Record<string, SeriesDef[]> = {
  "cpi-ref": [
    { title: "Inflation Rate YoY", label: "CPI 年率", format: pct },
    { title: "Core Inflation Rate YoY", label: "核心 CPI 年率", format: pct },
  ],
  "nfp-ref": [
    { title: "Non Farm Payrolls", label: "非农新增", format: jobs },
    { title: "Unemployment Rate", label: "失业率", format: pct },
  ],
  "pce-ref": [
    { title: "PCE Price Index YoY", label: "PCE 年率", format: pct },
    { title: "Core PCE Price Index YoY", label: "核心 PCE 年率", format: pct },
  ],
};

function prefixOf(event: EventRecord): string | null {
  const match = /^(cpi-ref|nfp-ref|pce-ref)-(\d{4}-\d{2})$/.exec(event.id);
  return match ? match[1] : null;
}

function refMonthOf(event: EventRecord): string | null {
  const match = /-(\d{4}-\d{2})$/.exec(event.id);
  return match ? match[1] : null;
}

function toUsDate(iso: string): string {
  return DateTime.fromISO(iso, { zone: "utc" }).setZone(NEW_YORK).toISODate() ?? "";
}

function tvUrl(monthStart: string): string {
  const start = DateTime.fromISO(`${monthStart}-01T00:00:00`, { zone: "utc" });
  const from = start.minus({ days: 1 }).toISO({ suppressMilliseconds: false });
  const to = start.plus({ months: 1, days: 1 }).toISO({ suppressMilliseconds: false });
  return `${TV_BASE}?from=${encodeURIComponent(from ?? "")}&to=${encodeURIComponent(to ?? "")}&countries=US`;
}

async function getJson(url: string, headers: Record<string, string> = {}): Promise<{ status: number; data: unknown | null; error?: string }> {
  const response = await fetchText(url, headers);
  if (!response.ok) return { status: response.status, data: null, error: response.status === 0 ? response.body : undefined };
  try {
    return { status: response.status, data: JSON.parse(response.body) as unknown };
  } catch {
    return { status: response.status, data: null, error: "不是 JSON" };
  }
}

export async function collectExpectations(log: string[]): Promise<void> {
  const events = listEvents();
  log.push("预期来源：数据共识用 TradingView 经济日历；美联储用 Kalshi 合约价；日本央行用 Polymarket 合约价。CPI、PCE 只采集年率。金十数据中心停在 2025 年 9 月、CME FedWatch 接口 401/502，本轮不再调用。");
  await collectDataConsensus(events, log);
  await collectFedPath(events, log);
  await collectFedDecisions(log);
  await collectBojPath(events, log);
  await collectBojDecisions(log);
  await collectReleaseComments(log);
  await collectMaxPain(log);
}

async function collectDataConsensus(events: EventRecord[], log: string[]): Promise<void> {
  const targets = events.filter((event) => event.status === "dated" && event.usDate && prefixOf(event));
  const months = [...new Set(targets.map((event) => (event.usDate as string).slice(0, 7)))].sort();
  const rowsByMonth = new Map<string, { url: string; rows: TvCalendarRow[] }>();
  for (const month of months) {
    const url = tvUrl(month);
    const result = await getJson(url, TV_HEADERS);
    const rows = result.data ? parseTradingViewCalendar(result.data, toUsDate) : null;
    if (!rows) {
      log.push(`TradingView ${month} 没有拿到可解析的日历（HTTP ${result.status}${result.error ? `，${result.error}` : ""}）。这个月的数据共识不写入。${url}`);
      continue;
    }
    rowsByMonth.set(month, { url, rows });
  }
  let consensusCount = 0;
  let releaseCount = 0;
  const noForecast: string[] = [];
  for (const event of targets) {
    const prefix = prefixOf(event) as string;
    const refMonth = refMonthOf(event);
    const bucket = rowsByMonth.get((event.usDate as string).slice(0, 7));
    if (!bucket) continue;
    const forecasts: ConsensusLine[] = [];
    const actuals: ConsensusLine[] = [];
    let dateMismatch: string | null = null;
    for (const def of SERIES_BY_PREFIX[prefix]) {
      const sameRef = bucket.rows.filter((row) => row.title === def.title && row.refMonth === refMonth);
      const row = sameRef.find((item) => item.usDate === event.usDate);
      if (!row) {
        if (sameRef[0]) dateMismatch = sameRef[0].usDate;
        continue;
      }
      if (row.forecast !== null) forecasts.push({ label: def.label, value: def.format(row, row.forecast) });
      if (row.actual !== null) actuals.push({ label: def.label, value: def.format(row, row.actual) });
    }
    if (dateMismatch) log.push(`TradingView 上 ${event.id} 的发布日是美东 ${dateMismatch}，库里是 ${event.usDate}。对不上的那几项不写。`);
    if (forecasts.length > 0) {
      const summary = forecasts.map((line) => `${line.label} ${line.value}`).join("；");
      const result = appendSnapshotIfChanged({
        eventId: event.id,
        kind: "data_consensus",
        sourceName: "TradingView 经济日历",
        sourceUrl: bucket.url,
        lines: forecasts,
        holdText: null,
        hikeText: null,
        cutText: null,
        basisPointsText: null,
        summary,
      });
      if (result === "appended") consensusCount += 1;
      log.push(result === "appended" ? `已追加数据共识：${event.id} ${summary}` : `数据共识没有变化：${event.id}`);
    } else {
      noForecast.push(event.id);
    }
    if (actuals.length > 0) {
      const valueText = actuals.map((line) => `${line.label} ${line.value}`).join("；");
      const last = listReleases(event.id).at(-1);
      if (!last || last.valueText !== valueText) {
        appendRelease({ eventId: event.id, summary: `TradingView 经济日历记录的公布值（参考月 ${refMonth}）。`, valueText, sourceUrl: bucket.url });
        releaseCount += 1;
        log.push(`已追加公布值：${event.id} ${valueText}`);
      }
    }
  }
  if (noForecast.length > 0) {
    log.push(`这些事件在 TradingView 上还没有共识数字，保持尚未记录：${noForecast.join("、")}。共识一般在发布前一两周才出现。`);
  }
  log.push(`数据共识本轮新写入 ${consensusCount} 条，公布值新写入 ${releaseCount} 条。`);
}

function rateSnapshot(event: EventRecord, meeting: MarketMeeting, sourceName: string, sourceUrl: string, note: string): "appended" | "unchanged" {
  const order = ["H0", "H25", "H26", "C25", "C26"];
  const outcomes = [...meeting.outcomes].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  const lines = outcomes.map((item) => ({ label: item.label, value: `${item.probability}%` }));
  const hold = outcomes.filter((item) => item.key === "H0");
  const hike = outcomes.filter((item) => item.key.startsWith("H") && item.key !== "H0");
  const cut = outcomes.filter((item) => item.key.startsWith("C"));
  const join = (list: typeof outcomes) => (list.length ? list.map((item) => `${item.label} ${item.probability}%`).join("；") : null);
  const top = [...outcomes].sort((a, b) => b.probability - a.probability)[0];
  const summary = lines.map((line) => `${line.label} ${line.value}`).join("；");
  return appendSnapshotIfChanged({
    eventId: event.id,
    kind: "rate_path",
    sourceName: `${sourceName}（${note}）`,
    sourceUrl,
    lines,
    holdText: hold[0] ? `${hold[0].probability}%` : null,
    hikeText: join(hike),
    cutText: join(cut),
    basisPointsText: top ? `最可能：${top.label}（${top.probability}%）` : null,
    summary,
  });
}

async function collectFedPath(events: EventRecord[], log: string[]): Promise<void> {
  const result = await getJson(KALSHI_URL);
  const meetings = result.data ? parseKalshiFedEvents(result.data) : null;
  if (!meetings) {
    log.push(`Kalshi 美联储合约没有拿到（HTTP ${result.status}${result.error ? `，${result.error}` : ""}）。利率路径保持尚未记录。${KALSHI_URL}`);
    return;
  }
  let written = 0;
  for (const meeting of meetings) {
    const usDate = toUsDate(meeting.endDate);
    const event = events.find((item) => item.id.startsWith("fomc-") && item.usDate === usDate);
    if (!event) continue;
    const outcome = rateSnapshot(event, meeting, "Kalshi 预测市场", KALSHI_URL, "合约买卖中间价，不是 CME FedWatch");
    if (outcome === "appended") written += 1;
    log.push(`${outcome === "appended" ? "已追加利率路径" : "利率路径没有变化"}：${event.id} ${meeting.outcomes.map((item) => `${item.label} ${item.probability}%`).join("；")}`);
  }
  const covered = new Set(meetings.map((meeting) => toUsDate(meeting.endDate)));
  const missing = events.filter((item) => item.id.startsWith("fomc-") && item.usDate && item.usDate >= isoNow().slice(0, 10) && !covered.has(item.usDate));
  if (missing.length) log.push(`Kalshi 没有这些会议的开放合约，保持尚未记录：${missing.map((item) => item.id).join("、")}。`);
  log.push(`美联储利率路径本轮新写入 ${written} 条。`);
}

async function collectBojPath(events: EventRecord[], log: string[]): Promise<void> {
  const result = await getJson(POLY_URL);
  const meetings = result.data ? parsePolymarketBojEvents(result.data) : null;
  if (!meetings) {
    log.push(`Polymarket 日本央行合约没有拿到（HTTP ${result.status}${result.error ? `，${result.error}` : ""}）。日本央行概率保持尚未记录。`);
    return;
  }
  let written = 0;
  const used = new Set<string>();
  for (const meeting of meetings) {
    const month = meeting.endDate.slice(0, 7);
    const event = events.find((item) => item.id.startsWith("boj-") && item.usDate?.slice(0, 7) === month);
    if (!event || used.has(event.id)) continue;
    used.add(event.id);
    const outcome = rateSnapshot(event, meeting, "Polymarket 预测市场", POLY_URL, `「${meeting.title}」合约买卖中间价`);
    if (outcome === "appended") written += 1;
    log.push(`${outcome === "appended" ? "已追加日本央行利率路径" : "日本央行利率路径没有变化"}：${event.id} ${meeting.outcomes.map((item) => `${item.label} ${item.probability}%`).join("；")}`);
  }
  const missing = events.filter((item) => item.id.startsWith("boj-") && item.usDate && item.usDate >= isoNow().slice(0, 10) && !used.has(item.id));
  if (missing.length) log.push(`Polymarket 没有这些日本央行会议的开放合约，保持尚未记录：${missing.map((item) => item.id).join("、")}。`);
  log.push(`日本央行利率路径本轮新写入 ${written} 条。`);
}
