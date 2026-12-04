import { DateTime } from "luxon";

export const BEIJING = "Asia/Shanghai";
export const NEW_YORK = "America/New_York";

export function beijingNow(now: DateTime<boolean> = DateTime.now()): DateTime<true> {
  return requireDateTime(now.setZone(BEIJING), "现在");
}

export function requireDateTime(value: DateTime<boolean>, label: string): DateTime<true> {
  if (!value.isValid) {
    throw new Error(`${label} 不是有效时间：${value.invalidReason ?? "unknown"}`);
  }
  return value as DateTime<true>;
}

export function clockInZone(
  date: string,
  time: string,
  zone: string,
): DateTime {
  return requireDateTime(DateTime.fromISO(`${date}T${time}`, { zone }), `${date} ${time} ${zone}`);
}

export function toBeijing(instant: DateTime): { date: string; time: string } {
  const bj = requireDateTime(instant.setZone(BEIJING), "北京时间");
  return { date: bj.toISODate() as string, time: bj.toFormat("HH:mm") };
}

export function fromNewYork(usDate: string, usTime: string): { date: string; time: string } {
  return toBeijing(clockInZone(usDate, usTime, NEW_YORK));
}

export function fromUtc(utcDate: string, utcTime: string): { date: string; time: string } {
  return toBeijing(clockInZone(utcDate, utcTime, "UTC"));
}

export type MonthWindow = {
  startDate: string;
  endDate: string;
  startLabel: string;
  endLabel: string;
};

export function defaultWindow(now: DateTime<boolean> = DateTime.now()): MonthWindow {
  const month = beijingNow(now).startOf("month");
  const start = month.minus({ months: 3 });
  const end = month.plus({ months: 6 }).endOf("month");
  return {
    startDate: start.toISODate() as string,
    endDate: end.toISODate() as string,
    startLabel: `${start.year}年${start.month}月`,
    endLabel: `${end.year}年${end.month}月`,
  };
}

const WEEKDAY = ["", "一", "二", "三", "四", "五", "六", "日"];

export function weekdayLabel(isoDate: string): string {
  const dt = requireDateTime(DateTime.fromISO(isoDate, { zone: BEIJING }), isoDate);
  return `周${WEEKDAY[dt.weekday]}`;
}

export function formatBeijingDate(isoDate: string): string {
  const dt = requireDateTime(DateTime.fromISO(isoDate, { zone: BEIJING }), isoDate);
  return `${dt.year}年${dt.month}月${dt.day}日`;
}

export function formatBeijingWhen(date: string | null, time: string | null): string {
  if (!date) return "日期未定";
  const day = `${formatBeijingDate(date)} ${weekdayLabel(date)}`;
  if (!time) return `${day}，钟点尚未记录`;
  return `${day} ${time}`;
}

/** 采集时间等 ISO 时间戳，改成可读的北京时间，不把整串 ISO 直接丢给读者。 */
export function formatCollectedAt(iso: string): string {
  const dt = DateTime.fromISO(iso, { setZone: true }).setZone(BEIJING);
  if (!dt.isValid) return iso;
  return `${dt.year}年${dt.month}月${dt.day}日 ${dt.toFormat("HH:mm")}`;
}

function civilDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${year}年${Number(month)}月${Number(day)}日`;
}

/** Beijing clock first. Eastern time, when known, sits in parentheses after it. */
export function formatClockLine(input: {
  beijingDate: string | null;
  beijingTime: string | null;
  usDate: string | null;
  usTime: string | null;
}): string {
  if (!input.beijingDate) return "日期未定";
  const beijing = input.beijingTime
    ? `北京时间 ${civilDate(input.beijingDate)} ${input.beijingTime}`
    : `北京时间 ${civilDate(input.beijingDate)}，钟点尚未记录`;
  if (!input.usDate || !input.usTime) return beijing;
  return `${beijing}（美东 ${civilDate(input.usDate)} ${input.usTime}）`;
}

/** 突发事件（如交易所被盗）没有确切钟点时，只显示日期，不编钟点。其他事件照旧。 */
export function eventClockLine(event: {
  id: string;
  beijingDate: string | null;
  beijingTime: string | null;
  usDate: string | null;
  usTime: string | null;
}): string {
  if (event.id.startsWith("hack-") && event.beijingDate && !event.beijingTime) {
    return `${civilDate(event.beijingDate)}（只有日期，没有确切钟点）`;
  }
  return formatClockLine(event);
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function parseMonthKey(value: string | undefined, fallback: DateTime): { year: number; month: number; key: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (!match) {
    return { year: fallback.year, month: fallback.month, key: monthKey(fallback.year, fallback.month) };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    return { year: fallback.year, month: fallback.month, key: monthKey(fallback.year, fallback.month) };
  }
  return { year, month, key: monthKey(year, month) };
}

export function monthCells(year: number, month: number): Array<{ date: string | null; day: number | null }> {
  const first = requireDateTime(
    DateTime.fromObject({ year, month, day: 1 }, { zone: BEIJING }),
    "月份",
  );
  const cells: Array<{ date: string | null; day: number | null }> = [];
  for (let i = 1; i < first.weekday; i += 1) cells.push({ date: null, day: null });
  const days = first.daysInMonth ?? 0;
  for (let day = 1; day <= days; day += 1) {
    const dt = first.set({ day });
    cells.push({ date: dt.toISODate(), day });
  }
  while (cells.length % 7 !== 0) cells.push({ date: null, day: null });
  return cells;
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number; key: string } {
  const dt = requireDateTime(
    DateTime.fromObject({ year, month, day: 1 }, { zone: BEIJING }).plus({ months: delta }),
    "翻月",
  );
  return { year: dt.year, month: dt.month, key: monthKey(dt.year, dt.month) };
}

export function isoNow(): string {
  return beijingNow().toISO() as string;
}

export function formatPct(ratio: number): string {
  const rounded = Math.round(ratio * 1000) / 10;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toFixed(1)}%`;
}

/** 摘要里如果已经写了「北京时间 …（美东 …）。」，显示时去掉，时间只由 formatClockLine 显示一次。 */
export function summaryWithoutClock(summary: string): string {
  return summary
    .replace(/北京时间\s*\d{4}年\d{1,2}月\d{1,2}日(\s*\d{1,2}:\d{2})?(（[^）]*）)?(，钟点尚未记录)?。?/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
