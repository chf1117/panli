import { cashCloseBeijing, describeUsSession, equityPlusOneHour, isAfterHoursEarnings, nasdaqSession, nextCashSession, sessionCloseEt } from "./market";
import type { EventRecord, Observation } from "./types";
import { beijingNow, clockInZone, formatBeijingDate, formatClockLine, fromNewYork, NEW_YORK, toBeijing } from "./time";
import { DateTime } from "luxon";

export type ReactionSlot = {
  instrument: string;
  instrumentLabel: string;
  windowKey: "plus_1h" | "us_cash_close" | "utc_day" | "next_cash_session";
  windowLabel: string;
  rangeText: string;
  valueText: string;
  note: string;
};

const OBSERVED = "这是该窗口里看到的涨跌，不表示由这件事导致。";

function latest(observations: Observation[], instrument: string, windowKey: string): Observation | null {
  const rows = observations.filter((row) => row.instrument === instrument && row.windowKey === windowKey);
  return rows.length ? rows[rows.length - 1] : null;
}

function instruments(event: EventRecord, trackPrice: boolean): Array<{ id: string; label: string; equity: boolean }> {
  if (event.marketScope === "crypto") {
    return [{ id: "BTC", label: "比特币", equity: false }];
  }
  if (event.marketScope === "stock") {
    if (!trackPrice || !event.symbol || event.symbol === "OPENAI") return [];
    return [{ id: event.symbol, label: event.symbol, equity: true }];
  }
  return [
    { id: "^IXIC", label: "纳斯达克综合指数", equity: true },
    { id: "BTC", label: "比特币", equity: false },
  ];
}

function plusOneRange(event: EventRecord): string {
  if (!event.beijingDate || !event.beijingTime) return "钟点尚未记录，1 小时窗口的起止还不能标。";
  const start = clockInZone(event.beijingDate, event.beijingTime, "Asia/Shanghai");
  const end = toBeijing(start.plus({ hours: 1 }));
  return `${formatBeijingDate(event.beijingDate)} ${event.beijingTime} → ${formatBeijingDate(end.date)} ${end.time}（北京时间）`;
}

function closeRange(event: EventRecord): string {
  if (!event.usDate) return "没有对应的美股交易日，收盘窗口还不能标。";
  const close = cashCloseBeijing(event.usDate);
  if (!close) return `这一天的美股现金盘${describeUsSession(event.usDate)}。没有收盘价可对齐。`;
  const premarket = event.usTime ? clockInZone(event.usDate, event.usTime, NEW_YORK) < clockInZone(event.usDate, "09:30", NEW_YORK) : false;
  const closeClock = formatClockLine({
    beijingDate: close.date,
    beijingTime: close.time,
    usDate: event.usDate,
    usTime: sessionCloseEtSafe(event.usDate),
  });
  if (premarket) {
    return `事件在盘前。这个窗口若有数字，量的是前收至收盘，不是事件后 1 小时。收盘是${closeClock}。`;
  }
  return `窗口是事件时刻到现金盘收盘。收盘是${closeClock}。`;
}

function sessionCloseEtSafe(usDate: string): string | null {
  return sessionCloseEt(usDate);
}

export function reactionSlots(
  event: EventRecord,
  observations: Observation[],
  trackPrice = true,
  now: DateTime = beijingNow(),
): ReactionSlot[] {
  const slots: ReactionSlot[] = [];
  const names = instruments(event, trackPrice);
  if (names.length === 0) {
    return [
      {
        instrument: event.symbol ?? "—",
        instrumentLabel: "自家股价",
        windowKey: "plus_1h",
        windowLabel: "不记股价",
        rangeText: "未上市或按名录不跟踪价格。",
        valueText: "不记股价",
        note: "没有价格可填，也不用 0 代替。",
      },
    ];
  }
  for (const name of names) {
    if (event.marketScope === "crypto" && !event.beijingTime) {
      slots.push(utcDaySlot(event, observations, name));
      continue;
    }
    if (name.equity && isAfterHoursEarnings(event)) {
      slots.push(nextCashSessionSlot(event, observations, name, now));
      continue;
    }
    slots.push(slotFor(event, observations, name, "plus_1h", now));
    // 比特币全天交易，美股收盘对它没有意义，只展示事件后 1 小时。库里已有的 BTC 收盘观察保留，不再展示。
    if (name.equity) slots.push(slotFor(event, observations, name, "us_cash_close", now));
  }
  return slots;
}

/** 盘后财报：看次日现金盘开盘到收盘。次日若休市，顺延到随后一个交易日，并写明。 */
export function nextSessionRange(event: EventRecord): { session: string | null; rangeText: string; skipped: boolean } {
  if (!event.usDate) return { session: null, rangeText: "没有对应的美股日期，次日现金盘还不能标。", skipped: false };
  const session = nextCashSession(event.usDate);
  if (!session) return { session: null, rangeText: "还没有找到随后的交易日，窗口还不能标。", skipped: false };
  const nextCalendar = DateTime.fromISO(event.usDate, { zone: NEW_YORK }).plus({ days: 1 }).toISODate() as string;
  const skipped = nextCalendar !== session;
  const closeEt = sessionCloseEt(session);
  const openBj = toBeijing(clockInZone(session, "09:30", NEW_YORK));
  const closeBj = closeEt ? cashCloseBeijing(session) : null;
  const clock = closeBj && closeEt
    ? `${formatBeijingDate(openBj.date)} ${openBj.time} → ${formatBeijingDate(closeBj.date)} ${closeBj.time}（北京时间；美东 ${formatBeijingDate(session)} 09:30–${closeEt}）`
    : `${formatBeijingDate(session)}（美东）`;
  if (skipped) {
    return {
      session,
      rangeText: `次日（美东 ${formatBeijingDate(nextCalendar)}）${describeUsSession(nextCalendar)}，改看随后一个交易日的现金盘开盘到收盘：${clock}。`,
      skipped: true,
    };
  }
  return { session, rangeText: `次日现金盘开盘到收盘：${clock}。`, skipped: false };
}

function nextCashSessionSlot(
  event: EventRecord,
  observations: Observation[],
  name: { id: string; label: string },
  now: DateTime,
): ReactionSlot {
  const saved = latest(observations, name.id, "next_cash_session");
  const { session, rangeText } = nextSessionRange(event);
  const windowLabel = "次日现金盘（开盘至收盘）";
  const closeBj = session ? cashCloseBeijing(session) : null;
  const ahead = closeBj ? clockInZone(closeBj.date, closeBj.time, "Asia/Shanghai") > now : true;
  if (saved && !ahead) {
    return {
      instrument: name.id,
      instrumentLabel: name.label,
      windowKey: "next_cash_session",
      windowLabel,
      rangeText: saved.windowRange || rangeText,
      valueText: saved.valueText,
      note: `${saved.note}${OBSERVED}`,
    };
  }
  return {
    instrument: name.id,
    instrumentLabel: name.label,
    windowKey: "next_cash_session",
    windowLabel,
    rangeText,
    valueText: "尚未记录",
    note: ahead ? `次日现金盘还没收盘，先写尚未记录。${OBSERVED}` : OBSERVED,
  };
}

/** 没有确切钟点、影响持续的突发事件：看事件当天（UTC 日）比特币日线开盘到收盘。 */
function utcDaySlot(event: EventRecord, observations: Observation[], name: { id: string; label: string }): ReactionSlot {
  const saved = latest(observations, name.id, "utc_day");
  const date = event.usDate ?? event.beijingDate;
  const next = date ? (DateTime.fromISO(date, { zone: "utc" }).plus({ days: 1 }).toISODate() as string) : null;
  const rangeText = date && next
    ? `${formatBeijingDate(date)} 00:00 → ${formatBeijingDate(next)} 00:00（UTC），即北京时间 ${formatBeijingDate(date)} 08:00 → ${formatBeijingDate(next)} 08:00。`
    : "日期还没有，窗口还不能标。";
  if (saved) {
    return {
      instrument: name.id,
      instrumentLabel: name.label,
      windowKey: "utc_day",
      windowLabel: "当天（UTC）",
      rangeText,
      valueText: saved.valueText,
      note: `${saved.note}${OBSERVED}`,
    };
  }
  return {
    instrument: name.id,
    instrumentLabel: name.label,
    windowKey: "utc_day",
    windowLabel: "当天（UTC）",
    rangeText,
    valueText: "尚未记录",
    note: `没有确切钟点，按 UTC 当天看。${OBSERVED}`,
  };
}

function slotFor(
  event: EventRecord,
  observations: Observation[],
  name: { id: string; label: string; equity: boolean },
  windowKey: "plus_1h" | "us_cash_close",
  now: DateTime,
): ReactionSlot {
  const priorClose = latest(observations, name.id, windowKey);
  const measuredPriorClose = Boolean(priorClose && /前收|不是从公布瞬间起算/.test(priorClose.note));
  const windowLabel = measuredPriorClose
    ? "该交易日现金盘（前收至收盘）"
    : windowKey === "plus_1h"
      ? "事件后 1 小时"
      : "当日美股收盘";
  const rangeText = windowKey === "plus_1h" ? plusOneRange(event) : closeRange(event);
  const saved = measuredPriorClose && windowKey === "plus_1h" ? null : priorClose;
  const ahead = windowStillAhead(event, windowKey, now);
  if (name.equity && cashWindowClosed(event, windowKey) && !(ahead && cashWindowWouldBeOpen(event, windowKey))) {
    return {
      instrument: name.id,
      instrumentLabel: name.label,
      windowKey,
      windowLabel: windowKey === "plus_1h" ? "事件后 1 小时" : "当日美股收盘",
      rangeText,
      valueText: "休市",
      note: `${closedReason(event, windowKey)}${OBSERVED}`,
    };
  }
  if (!event.beijingTime && windowKey === "plus_1h") {
    return {
      instrument: name.id,
      instrumentLabel: name.label,
      windowKey,
      windowLabel,
      rangeText,
      valueText: "尚未记录",
      note: `钟点尚未记录，1 小时涨跌无法计算。${OBSERVED}`,
    };
  }
  if (saved && !ahead) {
    return {
      instrument: name.id,
      instrumentLabel: name.label,
      windowKey,
      windowLabel,
      rangeText: measuredPriorClose ? rangeText : saved.windowRange || rangeText,
      valueText: saved.valueText,
      note: `${saved.note}${OBSERVED}`,
    };
  }
  return {
    instrument: name.id,
    instrumentLabel: name.label,
    windowKey,
    windowLabel,
    rangeText,
    valueText: "尚未记录",
    note: OBSERVED,
  };
}

function cashWindowClosed(event: EventRecord, windowKey: "plus_1h" | "us_cash_close"): boolean {
  if (!event.usDate) return true;
  if (nasdaqSession(event.usDate) === "closed") return true;
  if (windowKey === "plus_1h") return equityPlusOneHour(event.usDate, event.usTime) === "closed";
  return false;
}

function cashWindowWouldBeOpen(event: EventRecord, windowKey: "plus_1h" | "us_cash_close"): boolean {
  if (!event.usDate || nasdaqSession(event.usDate) === "closed") return false;
  if (windowKey === "plus_1h") return equityPlusOneHour(event.usDate, event.usTime) === "open";
  return true;
}

function windowStillAhead(event: EventRecord, windowKey: "plus_1h" | "us_cash_close", now: DateTime): boolean {
  if (windowKey === "plus_1h") {
    if (!event.beijingDate || !event.beijingTime) return false;
    return clockInZone(event.beijingDate, event.beijingTime, "Asia/Shanghai").plus({ hours: 1 }) > now;
  }
  if (!event.usDate) return false;
  const close = cashCloseBeijing(event.usDate);
  if (!close) return false;
  return clockInZone(close.date, close.time, "Asia/Shanghai") > now;
}

function closedReason(event: EventRecord, windowKey: "plus_1h" | "us_cash_close"): string {
  if (!event.usDate) return "没有美股交易日，现金盘按休市处理。";
  if (nasdaqSession(event.usDate) === "closed") return `同日美股${describeUsSession(event.usDate)}。`;
  if (windowKey === "plus_1h") return "这一小时落在现金盘交易时段之外。";
  return "现金盘没有这一窗口。";
}

export function beijingOfNewYork(usDate: string, usTime: string): { date: string; time: string } {
  return fromNewYork(usDate, usTime);
}
