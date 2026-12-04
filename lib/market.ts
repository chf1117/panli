import { DateTime } from "luxon";
import { NEW_YORK, clockInZone, toBeijing } from "./time";

/** NYSE cash holidays for 2026–2027. Source: https://www.nyse.com/trade/hours-calendars/ */
export const NYSE_CLOSED = new Set([
  "2026-01-01",
  "2026-01-19",
  "2026-02-16",
  "2026-04-03",
  "2026-05-25",
  "2026-06-19",
  "2026-07-03",
  "2026-09-07",
  "2026-11-26",
  "2026-12-25",
  "2027-01-01",
  "2027-01-18",
  "2027-02-15",
  "2027-03-26",
  "2027-05-31",
  "2027-06-18",
  "2027-07-05",
  "2027-09-06",
  "2027-11-25",
  "2027-12-24",
]);

/** Early cash close at 13:00 America/New_York. Same NYSE calendar. */
export const NYSE_EARLY = new Set(["2026-11-27", "2026-12-24", "2027-11-26"]);

export const HOLIDAY_NAMES: Record<string, string> = {
  "2026-01-01": "元旦",
  "2026-01-19": "马丁·路德·金日",
  "2026-02-16": "总统日",
  "2026-04-03": "耶稣受难日",
  "2026-05-25": "阵亡将士纪念日",
  "2026-06-19": "六月节",
  "2026-07-03": "独立日（调休）",
  "2026-09-07": "劳动节",
  "2026-11-26": "感恩节",
  "2026-12-25": "圣诞节",
  "2027-01-01": "元旦",
  "2027-01-18": "马丁·路德·金日",
  "2027-02-15": "总统日",
  "2027-03-26": "耶稣受难日",
  "2027-05-31": "阵亡将士纪念日",
  "2027-06-18": "六月节（调休）",
  "2027-07-05": "独立日（调休）",
  "2027-09-06": "劳动节",
  "2027-11-25": "感恩节",
  "2027-12-24": "圣诞节（调休）",
};

export type SessionKind = "closed" | "regular" | "early";

export function nasdaqSession(usDate: string): SessionKind {
  const dt = DateTime.fromISO(usDate, { zone: NEW_YORK });
  if (!dt.isValid) return "closed";
  if (dt.weekday === 6 || dt.weekday === 7) return "closed";
  if (NYSE_CLOSED.has(usDate)) return "closed";
  if (NYSE_EARLY.has(usDate)) return "early";
  return "regular";
}

export function sessionCloseEt(usDate: string): string | null {
  const session = nasdaqSession(usDate);
  if (session === "closed") return null;
  return session === "early" ? "13:00" : "16:00";
}

export function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  const first = DateTime.fromObject({ year, month, day: 1 }, { zone: NEW_YORK });
  const delta = (weekday - first.weekday + 7) % 7;
  return first.set({ day: 1 + delta + (n - 1) * 7 }).toISODate() as string;
}

export function lastWeekday(year: number, month: number, weekday: number): string {
  const last = DateTime.fromObject({ year, month, day: 1 }, { zone: "UTC" }).endOf("month");
  const delta = (last.weekday - weekday + 7) % 7;
  return last.minus({ days: delta }).toISODate() as string;
}

/** Third Friday, or the previous open session when that Friday is a full NYSE holiday. */
export function equityQuarterlyExpiry(year: number, month: number): { usDate: string; adjusted: boolean } {
  const friday = nthWeekday(year, month, 5, 3);
  if (nasdaqSession(friday) !== "closed") return { usDate: friday, adjusted: false };
  let cursor = DateTime.fromISO(friday, { zone: NEW_YORK }).minus({ days: 1 });
  while (nasdaqSession(cursor.toISODate() as string) === "closed") {
    cursor = cursor.minus({ days: 1 });
  }
  return { usDate: cursor.toISODate() as string, adjusted: true };
}

export function equityPlusOneHour(usDate: string, usTime: string | null): "closed" | "open" | "unknown" {
  if (!usTime) return "unknown";
  const session = nasdaqSession(usDate);
  if (session === "closed") return "closed";
  const start = clockInZone(usDate, usTime, NEW_YORK);
  const end = start.plus({ hours: 1 });
  const open = clockInZone(usDate, "09:30", NEW_YORK);
  const close = clockInZone(usDate, sessionCloseEt(usDate) as string, NEW_YORK);
  if (end <= open || start >= close) return "closed";
  return "open";
}

export function cashCloseBeijing(usDate: string): { date: string; time: string } | null {
  const close = sessionCloseEt(usDate);
  if (!close) return null;
  return toBeijing(clockInZone(usDate, close, NEW_YORK));
}

/** 美东 usDate 当天之后的下一个现金盘交易日（不含当天）。找不到就返回 null。 */
export function nextCashSession(usDate: string): string | null {
  let cursor = DateTime.fromISO(usDate, { zone: NEW_YORK });
  if (!cursor.isValid) return null;
  for (let i = 0; i < 12; i += 1) {
    cursor = cursor.plus({ days: 1 });
    const date = cursor.toISODate() as string;
    if (nasdaqSession(date) !== "closed") return date;
  }
  return null;
}

/** 事件时刻是否已经到了或过了当日现金盘收盘（盘后）。休市日上的公布也按盘后处理。 */
export function isAfterCashClose(usDate: string | null, usTime: string | null): boolean {
  if (!usDate || !usTime) return false;
  const close = sessionCloseEt(usDate);
  if (!close) return true;
  return clockInZone(usDate, usTime, NEW_YORK) >= clockInZone(usDate, close, NEW_YORK);
}

export function isAfterHoursEarnings(event: { category: string; usDate: string | null; usTime: string | null }): boolean {
  return event.category === "earnings" && isAfterCashClose(event.usDate, event.usTime);
}

export function describeUsSession(usDate: string): string {
  const session = nasdaqSession(usDate);
  if (session === "closed") {
    const name = HOLIDAY_NAMES[usDate];
    const dt = DateTime.fromISO(usDate, { zone: NEW_YORK });
    const weekend = dt.isValid && (dt.weekday === 6 || dt.weekday === 7);
    if (name) return `休市（${name}）`;
    if (weekend) return "休市（周末）";
    return "休市";
  }
  if (session === "early") return "提前收盘（美东 13:00）";
  return "常规交易（美东 09:30–16:00）";
}
