import Link from "next/link";
import {
  latestCommentsByEvents,
  latestReleasesByEvents,
  latestSnapshotsByEvents,
  listDatedBetween,
  listUndated,
  observationsByEvents,
} from "@/lib/db";
import { directionForEvent } from "@/lib/display";
import { importanceLabel } from "@/lib/importance";
import { describeUsSession, isAfterHoursEarnings } from "@/lib/market";
import type { Category, EventRecord } from "@/lib/types";
import {
  beijingNow,
  defaultWindow,
  formatBeijingDate,
  eventClockLine,
  monthCells,
  parseMonthKey,
  shiftMonth,
  summaryWithoutClock,
  weekdayLabel,
} from "@/lib/time";
import { SiteHeader } from "./site-header";
import { StanceLabel } from "./stance-label";

const CATEGORIES: Array<{ id: "all" | Category; label: string }> = [
  { id: "all", label: "全部" },
  { id: "macro", label: "宏观" },
  { id: "crypto", label: "加密" },
  { id: "earnings", label: "财报" },
];

function categoryLabel(category: Category): string {
  return CATEGORIES.find((item) => item.id === category)?.label ?? category;
}

function href(month: string, day: string, category: string): string {
  const params = new URLSearchParams({ m: month, d: day });
  if (category !== "all") params.set("c", category);
  return `/?${params.toString()}`;
}

export function CalendarBoard({ query }: { query: { m?: string; d?: string; c?: string } }) {
  const today = beijingNow();
  const todayDate = today.toISODate() as string;
  const selectedMonth = parseMonthKey(query.m, today);
  const category = CATEGORIES.some((item) => item.id === query.c) ? (query.c as "all" | Category) : "all";
  const cells = monthCells(selectedMonth.year, selectedMonth.month);
  const monthStart = cells.find((cell) => cell.date)?.date ?? `${selectedMonth.key}-01`;
  const monthEnd = [...cells].reverse().find((cell) => cell.date)?.date ?? monthStart;
  const inMonth = listDatedBetween(monthStart, monthEnd);
  const visible = category === "all" ? inMonth : inMonth.filter((event) => event.category === category);
  const byDate = new Map<string, EventRecord[]>();
  for (const event of visible) {
    if (!event.beijingDate) continue;
    const list = byDate.get(event.beijingDate) ?? [];
    list.push(event);
    byDate.set(event.beijingDate, list);
  }
  const day = query.d && query.d >= monthStart && query.d <= monthEnd ? query.d : todayDate >= monthStart && todayDate <= monthEnd ? todayDate : monthStart;
  const dayEvents = byDate.get(day) ?? [];
  const dayIds = dayEvents.map((event) => event.id);
  const snapshots = latestSnapshotsByEvents(dayIds);
  const releases = latestReleasesByEvents(dayIds);
  const comments = latestCommentsByEvents(dayIds);
  const observations = observationsByEvents(dayIds);
  const window = defaultWindow(today);
  const outside = monthStart < window.startDate || monthEnd > window.endDate;
  const prev = shiftMonth(selectedMonth.year, selectedMonth.month, -1);
  const next = shiftMonth(selectedMonth.year, selectedMonth.month, 1);
  const undated = listUndated().filter((event) => category === "all" || event.category === category);

  return (
    <>
      <SiteHeader current="home" />
      <main className="wrap">
        <div className="board">
          <section className="sheet pad">
            <div className="month-head">
              <h2>{selectedMonth.year}年{selectedMonth.month}月</h2>
              <div className="nav">
                <Link href={href(prev.key, `${prev.key}-01`, category)}>上一月</Link>
                <Link href={href(`${today.year}-${String(today.month).padStart(2, "0")}`, todayDate, category)}>本月</Link>
                <Link href={href(next.key, `${next.key}-01`, category)}>下一月</Link>
              </div>
            </div>
            <p className="muted">默认窗口 {window.startLabel}至{window.endLabel}，详见<Link href="/guide" className="inline-link">说明</Link>。今天是 {formatBeijingDate(todayDate)} {weekdayLabel(todayDate)}。格子上的圆点一颗代表一件事。</p>
            {outside ? <p className="banner">这一月在默认窗口之外。已经记过的事件仍留在数据目录里，不会因为滑出窗口被删掉。</p> : null}
            <div className="legend" aria-label="重要性">
              <span><i className="dot dot-red" /> 重大</span>
              <span><i className="dot dot-orange" /> 重要</span>
              <span><i className="dot dot-yellow" /> 关注</span>
            </div>
            <div className="filters">
              {CATEGORIES.map((item) => (
                <Link key={item.id} href={href(selectedMonth.key, day, item.id)} aria-current={category === item.id}>
                  {item.label}
                </Link>
              ))}
            </div>
            <div className="weekdays" aria-hidden="true">
              {["一", "二", "三", "四", "五", "六", "日"].map((label) => <span key={label}>{label}</span>)}
            </div>
            <div className="cal">
              {cells.map((cell, index) => {
                if (!cell.date || !cell.day) return <span key={`blank-${index}`} className="cal-cell is-out" />;
                const events = byDate.get(cell.date) ?? [];
                return (
                  <Link
                    key={cell.date}
                    href={href(selectedMonth.key, cell.date, category)}
                    className={`cal-cell${cell.date === day ? " is-selected" : ""}${cell.date === todayDate ? " is-today" : ""}`}
                    aria-label={`${formatBeijingDate(cell.date)}，${events.length}件事`}
                    aria-current={cell.date === day ? "date" : undefined}
                  >
                    <span className="cal-num">{cell.day}</span>
                    <span className="cal-dots">
                      {events.map((event) => (
                        <i key={event.id} className={`dot dot-${event.importance}`} title={`${importanceLabel(event.importance)} ${event.title}`}>
                          <span className="sr">{importanceLabel(event.importance)}</span>
                        </i>
                      ))}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
          <aside className="sheet pad day-panel" aria-label={`${formatBeijingDate(day)}的事件`}>
            <div className="day-head">
              <h2>{formatBeijingDate(day)}</h2>
              <span className="day-count">{dayEvents.length === 0 ? "无事件" : `${dayEvents.length} 件事`}</span>
            </div>
            <p className="day-sub">{weekdayLabel(day)} · 同日美股现金盘{describeUsSession(day)}。</p>
            <div className="day-scroll">
              {dayEvents.length === 0 ? (
                <p className="empty">这一天没有排进月历的事件。</p>
              ) : (
                <div className="day-list">
                  {dayEvents.map((event) => {
                    const snapshot = snapshots.get(event.id) ?? null;
                    const release = releases.get(event.id) ?? null;
                    const comment = comments.get(event.id) ?? null;
                    const { forecast, actual, showNumbers, showStance, btc, us } = directionForEvent(
                      event,
                      observations.get(event.id) ?? [],
                      comment,
                      snapshot,
                      release,
                    );
                    return (
                    <Link key={event.id} href={`/events/${event.id}`} className="event-link">
                      <span className="kicker">
                        <span className="pill"><i className={`dot dot-${event.importance}`} />{importanceLabel(event.importance)}</span>
                        <span>{categoryLabel(event.category)}</span>
                      </span>
                      <strong>{event.title}</strong>
                      <span className="event-time">{eventClockLine(event)}</span>
                      {summaryWithoutClock(event.summary) ? <span className="event-summary">{summaryWithoutClock(event.summary)}</span> : null}
                      {event.marketScope === "crypto" ? (
                        <span className="day-facts">
                          {(() => {
                            const obs = [...(observations.get(event.id) ?? [])].reverse().find((item) => item.instrument === "BTC" && (item.windowKey === "utc_day" || item.windowKey === "plus_1h"));
                            return (
                              <span className="day-fact">
                                <span className="day-fact-k">比特币</span>
                                <span className="day-fact-v">{obs ? `${obs.windowKey === "utc_day" ? "当天（UTC）" : "事件后 1 小时"} ${obs.valueText}` : "尚未记录"}</span>
                              </span>
                            );
                          })()}
                        </span>
                      ) : null}
                      {isAfterHoursEarnings(event) ? (
                        <span className="day-facts">
                          {(() => {
                            const obs = [...(observations.get(event.id) ?? [])].reverse().find((item) => item.windowKey === "next_cash_session");
                            return (
                              <span className="day-fact">
                                <span className="day-fact-k">{event.symbol ?? "股价"}</span>
                                <span className="day-fact-v">{obs ? `次日现金盘（开盘至收盘） ${obs.valueText}` : "次日现金盘（开盘至收盘） 尚未记录"}</span>
                              </span>
                            );
                          })()}
                        </span>
                      ) : null}
                      {showNumbers || showStance ? (
                        <span className="day-facts">
                          {event.expectationKind !== "none" ? (
                            <>
                              <span className="day-fact"><span className="day-fact-k">预期</span><span className="day-fact-v">{forecast ?? "尚未记录"}</span></span>
                              <span className="day-fact"><span className="day-fact-k">公布</span><span className={`day-fact-v${actual ? " is-actual" : " is-pending"}`}>{actual ?? "尚未记录"}</span></span>
                            </>
                          ) : null}
                          {showStance && btc ? (
                            <span className="day-fact"><span className="day-fact-k">比特币</span><StanceLabel kind={btc.kind} label={btc.label} className={`day-fact-v stance-${btc.kind}`} /><span className="day-fact-note">{btc.detail}</span></span>
                          ) : null}
                          {showStance && us ? (
                            <span className="day-fact"><span className="day-fact-k">美股</span><StanceLabel kind={us.kind} label={us.label} className={`day-fact-v stance-${us.kind}`} /><span className="day-fact-note">{us.detail}</span></span>
                          ) : null}
                        </span>
                      ) : null}
                    </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
        <section className="sheet pad" style={{ marginTop: 16 }}>
          <h2 className="sec-title">日期未定</h2>
          <p className="muted">这些事已经记下，但日期还没核实，所以不点在格子上。以后补上日期，旧记录还在。</p>
          {undated.length === 0 ? <p className="empty">没有未定日期的事。</p> : (
            <div className="day-list">
              {undated.map((event) => (
                <Link key={event.id} href={`/events/${event.id}`} className="event-link">
                  <span className="kicker">
                    <span className="pill"><i className={`dot dot-${event.importance}`} />{importanceLabel(event.importance)}</span>
                    <span>{categoryLabel(event.category)}</span>
                    <span>日期未定</span>
                  </span>
                  <strong>{event.title}</strong>
                  <span className="muted">{event.summary}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </>
  );
}
