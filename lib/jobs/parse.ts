const MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

export function parseUsLongDate(text: string): string | null {
  const match = /([A-Za-z]+)\.?\s+(\d{1,2}),\s+(20\d{2})/.exec(text);
  if (!match) return null;
  const month = MONTHS[match[1].toLowerCase()];
  const day = Number(match[2]);
  const year = Number(match[3]);
  if (!month || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export type SchedulePair = { ref: string; release: string };

/** Pairs a reference month with the following release date. Used on BLS CPI / employment tables. */
export function parseBlsSchedule(html: string): SchedulePair[] {
  const text = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const re =
    /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2})\s+([A-Za-z]{3,9}\.?\s+\d{1,2},\s+20\d{2})/g;
  const pairs: SchedulePair[] = [];
  for (const match of text.matchAll(re)) {
    const month = MONTHS[match[1].toLowerCase()];
    const release = parseUsLongDate(match[3]);
    if (!month || !release) continue;
    pairs.push({ ref: `${match[2]}-${String(month).padStart(2, "0")}`, release });
  }
  return pairs;
}

export type Jin10Forecast = { date: string; forecast: number; unit: string };

/** Jin10 datacenter rows are [日期, 今值, 预测值, 前值]. Forecast is kept only when it is a finite number. */
export function parseJin10Report(payload: unknown): { forecasts: Jin10Forecast[]; newestDate: string } | null {
  if (!payload || typeof payload !== "object") return null;
  const data = (payload as { data?: { keys?: Array<{ name?: string; unit?: string }>; values?: unknown } }).data;
  const keys = data?.keys;
  const values = data?.values;
  if (!keys || !Array.isArray(values)) return null;
  if (keys[0]?.name !== "日期" || keys[1]?.name !== "今值" || keys[2]?.name !== "预测值") return null;
  const unit = keys[2]?.unit ?? "";
  const forecasts: Jin10Forecast[] = [];
  let newestDate = "";
  for (const value of values) {
    if (!Array.isArray(value) || typeof value[0] !== "string") continue;
    if (value[0] > newestDate) newestDate = value[0];
    if (typeof value[2] !== "number" || !Number.isFinite(value[2])) continue;
    forecasts.push({ date: value[0], forecast: value[2], unit });
  }
  return { forecasts, newestDate };
}

export type FedWatchRange = { lowerBp: number; upperBp: number; probability: number };
export type FedWatchMeeting = { meetingDate: string; ranges: FedWatchRange[] };

/** Accepts CME-style forecast JSON. Returns null when the shape is not that payload. */
export function parseFedWatchForecasts(payload: unknown): FedWatchMeeting[] | null {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { forecasts?: unknown }).forecasts)
      ? (payload as { forecasts: unknown[] }).forecasts
      : null;
  if (!list) return null;
  const meetings: FedWatchMeeting[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") return null;
    const record = item as { meetingDt?: unknown; rateRange?: unknown };
    if (typeof record.meetingDt !== "string" || !Array.isArray(record.rateRange)) return null;
    const ranges: FedWatchRange[] = [];
    for (const range of record.rateRange) {
      if (!range || typeof range !== "object") return null;
      const row = range as { lowerRt?: unknown; upperRt?: unknown; probability?: unknown };
      if (typeof row.lowerRt !== "number" || typeof row.upperRt !== "number" || typeof row.probability !== "number") return null;
      if (!Number.isFinite(row.lowerRt) || !Number.isFinite(row.upperRt) || !Number.isFinite(row.probability)) return null;
      ranges.push({ lowerBp: row.lowerRt, upperBp: row.upperRt, probability: row.probability });
    }
    meetings.push({ meetingDate: record.meetingDt, ranges });
  }
  return meetings;
}

export function readEarningsUnix(payload: unknown): number | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as { quoteSummary?: { result?: Array<{ calendarEvents?: { earnings?: { earningsDate?: Array<{ raw?: number }> } } }> } };
  const raw = root.quoteSummary?.result?.[0]?.calendarEvents?.earnings?.earningsDate?.[0]?.raw;
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}

export function readEarningsEstimate(payload: unknown): boolean {
  const root = payload as { quoteSummary?: { result?: Array<{ calendarEvents?: { earnings?: { isEarningsDateEstimate?: boolean } } }> } } | null;
  return root?.quoteSummary?.result?.[0]?.calendarEvents?.earnings?.isEarningsDateEstimate === true;
}

export type DailyBar = { sessionDate: string; open: number | null; close: number };

export function readYahooDaily(payload: unknown, sessionDate: (unixSeconds: number) => string): DailyBar[] {
  if (!payload || typeof payload !== "object") return [];
  const result = (payload as { chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: Array<{ close?: Array<number | null>; open?: Array<number | null> }> } }> } }).chart
    ?.result?.[0];
  const stamps = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];
  const closes = quote?.close;
  const opens = quote?.open;
  if (!stamps || !closes) return [];
  const bars: DailyBar[] = [];
  for (let i = 0; i < stamps.length; i += 1) {
    const close = closes[i];
    if (typeof close !== "number" || !Number.isFinite(close) || close <= 0) continue;
    const rawOpen = opens?.[i];
    const open = typeof rawOpen === "number" && Number.isFinite(rawOpen) && rawOpen > 0 ? rawOpen : null;
    bars.push({ sessionDate: sessionDate(stamps[i]), open, close });
  }
  return bars;
}

export type MinuteBar = { openTime: number; open: number };

export function readBinanceKlines(payload: unknown): MinuteBar[] {
  if (!Array.isArray(payload)) return [];
  const bars: MinuteBar[] = [];
  for (const row of payload) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const openTime = Number(row[0]);
    const open = Number(row[1]);
    if (!Number.isFinite(openTime) || !Number.isFinite(open) || open <= 0) continue;
    bars.push({ openTime, open });
  }
  return bars;
}

/** Coinbase candles are [time seconds, low, high, open, close, volume]. */
export function readCoinbaseCandles(payload: unknown): MinuteBar[] {
  if (!Array.isArray(payload)) return [];
  const bars: MinuteBar[] = [];
  for (const row of payload) {
    if (!Array.isArray(row) || row.length < 4) continue;
    const openTime = Number(row[0]) * 1000;
    const open = Number(row[3]);
    if (!Number.isFinite(openTime) || !Number.isFinite(open) || open <= 0) continue;
    bars.push({ openTime, open });
  }
  bars.sort((a, b) => a.openTime - b.openTime);
  return bars;
}

export type TvCalendarRow = {
  title: string;
  usDate: string;
  refMonth: string;
  actual: number | null;
  forecast: number | null;
  unit: string;
  scale: string;
};

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** TradingView economic calendar: { status: "ok", result: [{ title, date, referenceDate, actual, forecast, unit, scale }] }. */
export function parseTradingViewCalendar(payload: unknown, toUsDate: (iso: string) => string): TvCalendarRow[] | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as { status?: unknown; result?: unknown };
  if (root.status !== "ok" || !Array.isArray(root.result)) return null;
  const rows: TvCalendarRow[] = [];
  for (const item of root.result) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.title !== "string" || typeof row.date !== "string" || typeof row.referenceDate !== "string") continue;
    rows.push({
      title: row.title,
      usDate: toUsDate(row.date),
      refMonth: row.referenceDate.slice(0, 7),
      actual: finiteOrNull(row.actual),
      forecast: finiteOrNull(row.forecast),
      unit: typeof row.unit === "string" ? row.unit : "",
      scale: typeof row.scale === "string" ? row.scale : "",
    });
  }
  return rows;
}

export type OutcomeProbability = { key: string; label: string; probability: number };
export type MarketMeeting = { endDate: string; title: string; outcomes: OutcomeProbability[] };

function priceToPercent(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
}

/** Midpoint of bid and ask when both exist and ask > 0, else last price. Returned as 0–100. */
export function midpointPercent(bid: unknown, ask: unknown, last: unknown): number | null {
  const b = priceToPercent(bid);
  const a = priceToPercent(ask);
  if (b !== null && a !== null && a > 0 && a >= b) return Math.round(((a + b) / 2) * 1000) / 10;
  const l = priceToPercent(last);
  return l === null ? null : Math.round(l * 1000) / 10;
}

const KALSHI_FED_OUTCOMES: Record<string, string> = {
  H0: "维持",
  H25: "加息 25 个基点",
  H26: "加息超过 25 个基点",
  C25: "降息 25 个基点",
  C26: "降息超过 25 个基点",
};

/** Kalshi events?series_ticker=KXFEDDECISION&with_nested_markets=true */
export function parseKalshiFedEvents(payload: unknown): MarketMeeting[] | null {
  if (!payload || typeof payload !== "object") return null;
  const events = (payload as { events?: unknown }).events;
  if (!Array.isArray(events)) return null;
  const meetings: MarketMeeting[] = [];
  for (const item of events) {
    if (!item || typeof item !== "object") continue;
    const event = item as { strike_date?: unknown; title?: unknown; markets?: unknown };
    if (typeof event.strike_date !== "string" || !Array.isArray(event.markets)) continue;
    const outcomes: OutcomeProbability[] = [];
    for (const raw of event.markets) {
      if (!raw || typeof raw !== "object") continue;
      const market = raw as Record<string, unknown>;
      if (market.status !== "active" || typeof market.ticker !== "string") continue;
      const key = market.ticker.split("-").at(-1) ?? "";
      const label = KALSHI_FED_OUTCOMES[key];
      if (!label) continue;
      const probability = midpointPercent(market.yes_bid_dollars, market.yes_ask_dollars, market.last_price_dollars);
      if (probability === null) continue;
      outcomes.push({ key, label, probability });
    }
    if (outcomes.length > 0) meetings.push({ endDate: event.strike_date, title: String(event.title ?? ""), outcomes });
  }
  return meetings;
}


/** 已结算的美联储合约：看 result=yes，不把结算价当成会前隐含概率。 */
export function parseKalshiSettledFed(payload: unknown): Array<{ endDate: string; yesKey: string; yesLabel: string }> {
  if (!payload || typeof payload !== "object") return [];
  const events = (payload as { events?: unknown }).events;
  if (!Array.isArray(events)) return [];
  const meetings: Array<{ endDate: string; yesKey: string; yesLabel: string }> = [];
  for (const item of events) {
    if (!item || typeof item !== "object") continue;
    const event = item as { strike_date?: unknown; markets?: unknown };
    if (typeof event.strike_date !== "string" || !Array.isArray(event.markets)) continue;
    for (const raw of event.markets) {
      if (!raw || typeof raw !== "object") continue;
      const market = raw as Record<string, unknown>;
      if (market.result !== "yes" || typeof market.ticker !== "string") continue;
      const key = market.ticker.split("-").at(-1) ?? "";
      const label = KALSHI_FED_OUTCOMES[key];
      if (!label) continue;
      meetings.push({ endDate: event.strike_date, yesKey: key, yesLabel: label });
      break;
    }
  }
  return meetings;
}

const POLY_BOJ_OUTCOMES: Record<string, { key: string; label: string }> = {
  "no change": { key: "H0", label: "维持" },
  "25 bps increase": { key: "H25", label: "加息 25 个基点" },
  "50+ bps increase": { key: "H26", label: "加息 50 个基点及以上" },
  "25 bps decrease": { key: "C25", label: "降息 25 个基点" },
  "50+ bps decrease": { key: "C26", label: "降息 50 个基点及以上" },
};

/** Polymarket gamma events: [{ title, endDate, closed, markets: [{ groupItemTitle, bestBid, bestAsk, outcomePrices }] }] */
export function parsePolymarketBojEvents(payload: unknown): MarketMeeting[] | null {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { events?: unknown }).events)
      ? (payload as { events: unknown[] }).events
      : null;
  if (!list) return null;
  const meetings: MarketMeeting[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const event = item as { title?: unknown; endDate?: unknown; closed?: unknown; markets?: unknown };
    if (typeof event.title !== "string" || !/^Bank of Japan Decision in /i.test(event.title)) continue;
    if (event.closed === true || typeof event.endDate !== "string" || !Array.isArray(event.markets)) continue;
    const outcomes: OutcomeProbability[] = [];
    for (const raw of event.markets) {
      if (!raw || typeof raw !== "object") continue;
      const market = raw as Record<string, unknown>;
      if (market.closed === true) continue;
      const name = typeof market.groupItemTitle === "string" ? market.groupItemTitle.trim().toLowerCase() : "";
      const mapped = POLY_BOJ_OUTCOMES[name];
      if (!mapped) continue;
      let last: unknown = null;
      if (typeof market.outcomePrices === "string") {
        try {
          last = (JSON.parse(market.outcomePrices) as unknown[])[0];
        } catch {
          last = null;
        }
      }
      const probability = midpointPercent(market.bestBid, market.bestAsk, last);
      if (probability === null) continue;
      outcomes.push({ ...mapped, probability });
    }
    if (outcomes.length > 0) meetings.push({ endDate: event.endDate, title: event.title, outcomes });
  }
  return meetings;
}

export type FedDecision = {
  action: "hold" | "hike" | "cut";
  basisPoints: number | null;
  rangeText: string;
  valueText: string;
  dissentText: string | null;
};

function toPercent(token: string): string | null {
  const compact = token.trim().replace(/percent$/i, "").trim();
  const mixed = /^(\d+)\s*-\s*(\d+)\s*\/\s*(\d+)$/.exec(compact);
  if (mixed) {
    const value = Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
    if (!Number.isFinite(value)) return null;
    return formatPct(value);
  }
  const simple = Number(compact.replace(/,/g, ""));
  if (!Number.isFinite(simple)) return null;
  return formatPct(simple);
}

function formatPct(value: number): string {
  const text = value.toFixed(2).replace(/\.?0+$/, "");
  return `${text}%`;
}

function rangePhrase(lower: string, upper: string): string {
  return `${toPercent(lower) ?? lower}–${toPercent(upper) ?? upper}`;
}

/** 从美联储公开声明正文里抽出维持/加息/降息和目标区间。解析不到就返回 null。 */
export function parseFedStatement(html: string): FedDecision | null {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
  const decision = /The Committee decided to (maintain|raise|lower) the target range for the federal funds rate(?: by ([^.]*?) percentage point)?(?: to| at) ([^.]*?) to ([^.]*?) percent/i.exec(text);
  if (!decision) return null;
  const verb = decision[1].toLowerCase();
  const action = verb === "maintain" ? "hold" : verb === "raise" ? "hike" : "cut";
  let basisPoints: number | null = null;
  if (decision[2]) {
    const amount = decision[2].toLowerCase();
    if (amount.includes("1/4") || amount.includes("quarter")) basisPoints = 25;
    else if (amount.includes("1/2") || amount.includes("half")) basisPoints = 50;
    else if (amount.includes("3/4")) basisPoints = 75;
  }
  const rangeText = rangePhrase(decision[3], decision[4]);
  const valueText =
    action === "hold"
      ? `维持联邦基金利率目标区间 ${rangeText}`
      : action === "hike"
        ? `加息${basisPoints ? ` ${basisPoints} 个基点，` : "，"}联邦基金利率目标区间至 ${rangeText}`
        : `降息${basisPoints ? ` ${basisPoints} 个基点，` : "，"}联邦基金利率目标区间至 ${rangeText}`;
  const dissent = /Voting against the monetary policy action were (.+?), who preferred/i.exec(text);
  return { action, basisPoints, rangeText, valueText, dissentText: dissent ? dissent[1].trim() : null };
}
