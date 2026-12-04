import { DateTime } from "luxon";
import { appendObservation, latestObservation, listDatedBetween, listWatchlist, setImportance, upsertQuote } from "../db";
import { importanceAfterBtcMove } from "../importance";
import { cashCloseBeijing, isAfterHoursEarnings, nasdaqSession, nextCashSession } from "../market";
import { reactionSlots } from "../reactions";
import { beijingNow, clockInZone, formatPct, NEW_YORK } from "../time";
import { fetchJson } from "./http";
import { readBinanceKlines, readCoinbaseCandles, readYahooDaily, type MinuteBar } from "./parse";

function sessionDate(unixSeconds: number): string {
  return DateTime.fromSeconds(unixSeconds, { zone: NEW_YORK }).toISODate() as string;
}

async function yahooDaily(symbol: string, startSec: number, endSec: number) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${startSec}&period2=${endSec}&interval=1d`;
  const payload = await fetchJson(url);
  // 当天美股还没收盘时，日线最后一根是盘中价，不算收盘，丢掉。
  const ny = DateTime.now().setZone(NEW_YORK);
  const today = ny.toISODate();
  const closed = ny.hour > 16 || (ny.hour === 16 && ny.minute >= 5);
  const bars = readYahooDaily(payload, sessionDate).filter((bar) => closed || bar.sessionDate !== today);
  return { url, bars };
}

export async function collectClosesAndReactions(log: string[]): Promise<void> {
  const now = beijingNow();
  const start = now.minus({ months: 5 }).startOf("month").toISODate() as string;
  const end = now.plus({ months: 1 }).endOf("month").toISODate() as string;
  const events = listDatedBetween(start, end).filter((event) => {
    if (!event.beijingDate || !event.beijingTime) return false;
    const instant = clockInZone(event.beijingDate, event.beijingTime, "Asia/Shanghai");
    return instant < now.minus({ hours: 2 });
  });

  let wrote = 0;
  let missed = 0;
  const budget = { btc: 8, session: 8 };
  for (const event of events) {
    const slots = reactionSlots(event, []);
    for (const slot of slots) {
      if (slot.windowKey === "utc_day") continue;
      if (slot.valueText === "休市" || slot.valueText === "不记股价") continue;
      if (latestObservation(event.id, slot.instrument, slot.windowKey)) continue;
      const value = await observe(event, slot.instrument, slot.windowKey, budget);
      if (value === "skip") continue;
      if (!value) {
        missed += 1;
        continue;
      }
      appendObservation({
        eventId: event.id,
        instrument: slot.instrument,
        windowKey: slot.windowKey,
        windowLabel: value.note.includes("前收") ? "该交易日现金盘（前收至收盘）" : slot.windowLabel,
        windowRange: slot.rangeText,
        valueText: value.text,
        sourceUrl: value.sourceUrl,
        note: value.note,
      });
      wrote += 1;
      if (slot.instrument === "BTC" && slot.windowKey === "plus_1h" && event.id.startsWith("btc-opex-")) {
        const decision = importanceAfterBtcMove({
          kind: "quarterly_expiry",
          absMove1h: Math.abs(value.ratio),
          hasVerifiedLiquidation: false,
        });
        setImportance(event.id, decision.importance, decision.note);
        log.push(`${event.title} 的 1 小时波动已记录，重要性改为${decision.importance === "red" ? "重大" : decision.importance === "yellow" ? "关注" : "重要"}。${decision.note}`);
      }
    }
  }
  log.push(wrote === 0 ? "这一轮没有写入新的价格观察。" : `这一轮写入 ${wrote} 条价格观察。`);
  if (missed > 0) {
    log.push(`${missed} 个窗口去取了行情但没有解析成功，仍是尚未记录。盘中 1 小时若没有分钟线，也不会用全日涨跌冒充。`);
  }

  const listed = listWatchlist().filter((item) => item.trackPrice && item.listing === "listed");
  const endSec = Math.floor(Date.now() / 1000) + 86400;
  const startSec = endSec - 20 * 86400;
  for (const item of listed) {
    const daily = await yahooDaily(item.symbol, startSec, endSec);
    const last = daily.bars.at(-1);
    if (!last) {
      log.push(`${item.symbol} 最近收盘没有解析到，保持尚未记录。`);
      continue;
    }
    upsertQuote({
      symbol: item.symbol,
      sessionDate: last.sessionDate,
      closeText: last.close.toFixed(2),
      sourceUrl: daily.url,
      note: "现金盘日线收盘，来自行情接口。不是事件归因。",
    });
    log.push(`${item.symbol} 记录了 ${last.sessionDate} 的收盘。`);
  }
}

async function observe(
  event: { usDate: string | null; usTime: string | null; beijingDate: string | null; beijingTime: string | null },
  instrument: string,
  windowKey: "plus_1h" | "us_cash_close" | "next_cash_session",
  budget: { btc: number; session: number },
): Promise<{ text: string; ratio: number; sourceUrl: string; note: string } | "skip" | null> {
  if (windowKey === "next_cash_session") {
    if (!isAfterHoursEarnings({ category: "earnings", usDate: event.usDate, usTime: event.usTime }) || !event.usDate) return "skip";
    if (instrument === "BTC") return "skip";
    const session = nextCashSession(event.usDate);
    if (!session) return "skip";
    const close = cashCloseBeijing(session);
    if (!close || clockInZone(close.date, close.time, "Asia/Shanghai") > beijingNow()) return "skip";
    if (budget.session <= 0) return "skip";
    budget.session -= 1;
    return nextSessionChange(instrument, event.usDate, session);
  }
  if (!event.beijingDate || !event.beijingTime) return "skip";
  if (instrument === "BTC" && windowKey === "plus_1h") {
    if (budget.btc <= 0) return "skip";
    budget.btc -= 1;
    return btcHour(event.beijingDate, event.beijingTime);
  }
  if (windowKey === "us_cash_close" && event.usDate && event.usTime && instrument !== "BTC") {
    const eventEt = clockInZone(event.usDate, event.usTime, NEW_YORK);
    const open = clockInZone(event.usDate, "09:30", NEW_YORK);
    if (eventEt < open && nasdaqSession(event.usDate) !== "closed") {
      if (budget.session <= 0) return "skip";
      budget.session -= 1;
      return sessionChange(instrument, event.usDate);
    }
  }
  return "skip";
}

function moveFromMinutes(bars: MinuteBar[], startMs: number, endMs: number): number | null {
  const first = bars.find((bar) => Math.abs(bar.openTime - startMs) <= 90_000);
  const last = bars.find((bar) => Math.abs(bar.openTime - endMs) <= 90_000);
  if (!first || !last || first.open <= 0) return null;
  const ratio = (last.open - first.open) / first.open;
  return Number.isFinite(ratio) ? ratio : null;
}

async function btcHour(date: string, time: string): Promise<{ text: string; ratio: number; sourceUrl: string; note: string } | null> {
  const start = clockInZone(date, time, "Asia/Shanghai");
  const startMs = start.toMillis();
  const endMs = start.plus({ hours: 1 }).toMillis();
  const binanceUrl = `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1m&startTime=${startMs}&endTime=${endMs + 60_000}&limit=80`;
  const binanceMove = moveFromMinutes(readBinanceKlines(await fetchJson(binanceUrl)), startMs, endMs);
  if (binanceMove != null) {
    return {
      text: formatPct(binanceMove),
      ratio: binanceMove,
      sourceUrl: binanceUrl,
      note: "按币安 BTCUSDT 1 分钟 K 线的开盘价观察，从事件时刻到 1 小时后。",
    };
  }
  const coinbaseUrl = `https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=60&start=${encodeURIComponent(start.minus({ minutes: 1 }).toUTC().toISO() ?? "")}&end=${encodeURIComponent(start.plus({ hours: 1, minutes: 2 }).toUTC().toISO() ?? "")}`;
  const coinbaseMove = moveFromMinutes(readCoinbaseCandles(await fetchJson(coinbaseUrl)), startMs, endMs);
  if (coinbaseMove == null) return null;
  return {
    text: formatPct(coinbaseMove),
    ratio: coinbaseMove,
    sourceUrl: coinbaseUrl,
    note: "币安分钟线没有取到。改按 Coinbase BTC-USD 1 分钟 K 线的开盘价观察，从事件时刻到 1 小时后。",
  };
}


async function nextSessionChange(
  symbol: string,
  eventUsDate: string,
  sessionDate: string,
): Promise<{ text: string; ratio: number; sourceUrl: string; note: string } | null> {
  const day = DateTime.fromISO(sessionDate, { zone: NEW_YORK });
  const startSec = Math.floor(day.minus({ days: 12 }).toSeconds());
  const endSec = Math.floor(day.plus({ days: 3 }).toSeconds());
  const daily = await yahooDaily(symbol, startSec, endSec);
  const bar = daily.bars.find((item) => item.sessionDate === sessionDate);
  if (!bar || bar.open == null || bar.open <= 0) return null;
  const ratio = (bar.close - bar.open) / bar.open;
  if (!Number.isFinite(ratio)) return null;
  const nextCalendar = DateTime.fromISO(eventUsDate, { zone: NEW_YORK }).plus({ days: 1 }).toISODate();
  const skipNote = nextCalendar && nextCalendar !== sessionDate ? "次日不是交易日，已改看随后一个交易日。" : "";
  return {
    text: formatPct(ratio),
    ratio,
    sourceUrl: daily.url,
    note: `按雅虎日线，取该窗口交易日的开盘价到收盘价。${skipNote}`.trim(),
  };
}

async function sessionChange(symbol: string, usDate: string): Promise<{ text: string; ratio: number; sourceUrl: string; note: string } | null> {
  const day = DateTime.fromISO(usDate, { zone: NEW_YORK });
  const startSec = Math.floor(day.minus({ days: 12 }).toSeconds());
  const endSec = Math.floor(day.plus({ days: 3 }).toSeconds());
  const daily = await yahooDaily(symbol, startSec, endSec);
  const index = daily.bars.findIndex((bar) => bar.sessionDate === usDate);
  if (index <= 0) return null;
  const previous = daily.bars[index - 1];
  const current = daily.bars[index];
  const ratio = (current.close - previous.close) / previous.close;
  if (!Number.isFinite(ratio)) return null;
  return {
    text: formatPct(ratio),
    ratio,
    sourceUrl: daily.url,
    note: `盘前事件。数字是 ${previous.sessionDate} 收盘到 ${current.sessionDate} 收盘，不是从公布瞬间起算。`,
  };
}
