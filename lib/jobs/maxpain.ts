import { appendMaxPain, listEvents, listMaxPain } from "../db";
import { lastWeekday } from "../market";
import { formatCollectedAt } from "../time";
import { fetchText } from "./http";

const XOOMAR_URL = "https://xoomar.com/api/markets/options/BTC";
const XOOMAR_PAGE = "https://xoomar.com/markets/options";

type XoomarExpiry = { expiry?: unknown; maxPain?: unknown };
type XoomarPayload = {
  data?: { expiries?: XoomarExpiry[]; updatedAt?: unknown };
  updatedAt?: unknown;
  canonicalUrl?: unknown;
  meta?: { source?: unknown };
};

function isQuarterlyExpiry(isoDate: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (![3, 6, 9, 12].includes(month)) return false;
  return lastWeekday(year, month, 5) === isoDate;
}

function formatUsd(value: number): string {
  return `${value.toLocaleString("en-US")} 美元`;
}

function snapshotClock(payload: XoomarPayload): string | null {
  const raw = payload.data && typeof payload.data.updatedAt === "string" ? payload.data.updatedAt : typeof payload.updatedAt === "string" ? payload.updatedAt : null;
  if (!raw) return null;
  const label = formatCollectedAt(raw);
  return label === raw ? null : label;
}

export async function collectMaxPain(log: string[]): Promise<void> {
  const events = listEvents().filter((event) => event.id.startsWith("btc-opex-") && event.hasMaxPain);
  if (events.length === 0) {
    log.push("没有需要采集最大痛点的比特币季度期权事件。");
    return;
  }
  const response = await fetchText(XOOMAR_URL);
  if (!response.ok) {
    log.push(`最大痛点未写入：免费来源 XOOMAR 没有返回可用数据（HTTP ${response.status}）。采不到就留空，不改用付费接口。${XOOMAR_URL}`);
    return;
  }
  let payload: XoomarPayload;
  try {
    payload = JSON.parse(response.body) as XoomarPayload;
  } catch {
    log.push(`最大痛点未写入：XOOMAR 返回的内容不是 JSON。${XOOMAR_URL}`);
    return;
  }
  const rows = Array.isArray(payload.data?.expiries) ? payload.data.expiries : [];
  const byExpiry = new Map<string, number>();
  for (const row of rows) {
    if (typeof row.expiry !== "string" || typeof row.maxPain !== "number" || !Number.isFinite(row.maxPain)) continue;
    if (!isQuarterlyExpiry(row.expiry)) continue;
    byExpiry.set(row.expiry, row.maxPain);
  }
  const snapshot = snapshotClock(payload);
  const sourceName = "XOOMAR 提供的 Deribit 季度期权最大痛点快照（第三方，不是 Deribit 官方，也不是 Coinglass）";
  const sourceUrl = typeof payload.canonicalUrl === "string" && payload.canonicalUrl.startsWith("http") ? payload.canonicalUrl : XOOMAR_PAGE;
  let wrote = 0;
  for (const event of events) {
    if (!event.usDate) {
      log.push(`${event.title} 没有到期日，最大痛点不写入。`);
      continue;
    }
    const value = byExpiry.get(event.usDate);
    if (value == null) {
      log.push(`${event.title}（到期 ${event.usDate}）在 XOOMAR 当季快照里没有季度最大痛点，保持尚未记录。`);
      continue;
    }
    const valueText = formatUsd(value);
    const summary = snapshot ? `${sourceName}。快照时间 ${snapshot}。` : `${sourceName}。`;
    const latest = listMaxPain(event.id).at(-1);
    if (latest && latest.valueText === valueText) {
      log.push(`${event.title} 最大痛点仍是 ${valueText}，不重复追加。`);
      continue;
    }
    appendMaxPain({
      eventId: event.id,
      summary,
      valueText,
      sourceUrl,
    });
    wrote += 1;
    log.push(`${event.title} 写入最大痛点 ${valueText}，来源 XOOMAR（${sourceUrl}）。`);
  }
  if (wrote === 0) {
    log.push("这一轮没有追加新的最大痛点。");
  }
}
