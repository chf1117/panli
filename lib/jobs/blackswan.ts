import { DateTime } from "luxon";
import { appendObservation, getBlackSwanCandidate, getEvent, insertEvent, latestObservation, saveBlackSwanCandidate } from "../db";
import { BTC_MOVE_THRESHOLD } from "../importance";
import { formatPct } from "../time";
import type { CatalogEvent } from "../types";
import { fetchJson, fetchText } from "./http";

/**
 * 交易所被盗等突发事件的收录。
 * 候选名单是人工核对过的已确认事件（官方公告或已确认报道），不是传闻，也不是自动爬来的线索。
 * 有确切钟点：看事件后至少 1 小时（用 1 分钟 K 线拼成 1 小时）。
 * 没有确切钟点、影响持续：看 UTC 当天，币安 BTCUSDT 日 K 线开盘到收盘。
 * 波动达到 3% 才列入日历并标红，否则不列入。
 */

type Source = { name: string; url: string };

type Candidate = {
  id: string;
  exchange: string;
  title: string;
  /** 事件当天，UTC 日期。 */
  utcDate: string;
  /** 官方给出的确切时刻（UTC）。没有就是 null，按天算。 */
  exactUtc: string | null;
  summary: string;
  sourceName: string;
  sourceUrl: string;
  sources: Source[];
};

const BINANCE_OFFICIAL = "https://www.binance.com/en/support/announcement/detail/c5a8729a97ac486d963784d96c5642d7";

export const BLACK_SWAN_CANDIDATES: Candidate[] = [
  {
    id: "hack-bitget-2026-09-24",
    exchange: "Bitget",
    title: "Bitget 交易所被盗事件",
    utcDate: "2026-09-24",
    exactUtc: "2026-09-24T18:31:00Z",
    summary:
      "Bitget 官方说，2026 年 9 月 24 日 18:31（UTC）出现首笔未经授权的热钱包划转，19:05（UTC）对账系统发现异常，随即暂停提币。Bitget 先估计受影响资产约 3.516 亿美元，后确认约 3.875 亿美元。官方称冷钱包未受影响，损失由用户保护基金覆盖，并与 Mandiant、SlowMist 一起调查，提币于 10 月 2 日恢复。",
    sourceName: "Bitget 官方公告",
    sourceUrl: "https://www.bitget.com/support/articles/12560603896024",
    sources: [
      { name: "Bitget 官方公告：首次安全通知（2026-09-24）", url: "https://www.bitget.com/support/articles/12560603896024" },
      { name: "Bitget 官方公告：资金追踪与追回奖励（2026-09-25）", url: "https://www.bitget.com/support/articles/12560603896108" },
      { name: "Bitget 官方事件时间线", url: "https://www.bitget.com/campaigns/bitget-security-incident-2026" },
    ],
  },
  {
    id: "hack-binance-2026-10-29",
    exchange: "币安",
    title: "币安交易所被盗事件",
    utcDate: "2026-10-29",
    exactUtc: null,
    summary:
      "2026 年 10 月 29 日（美东周四），币安披露发生安全事件，有人提交了未经授权的提币交易。币安称初步调查显示可能涉及一台被入侵的 DevOps 工程师笔记本电脑，攻击者借此进入服务容器，没有发现钱包私钥泄露；估计受影响总额约 63 亿美元，已与区块链合作方在链上冻结约 30 亿美元。币安暂停提币并撤销受影响的地址授权，承诺用 SAFU 基金和公司资金补足全部损失，并预留超过 63.4 亿美元，其中约 50 亿美元已是被盗的同类资产。币安 11 月 1 日起分阶段恢复提币，称已补足约 95% 的受影响金额，用户资金安全。TRM Labs 和 Chainalysis 把这起事件归于朝鲜关联团伙 TraderTraitor，这是分析公司的判断，币安公告只说正与执法部门一起确认责任人；以上取自币安公告、CNBC 和 Decrypt 的报道。",
    sourceName: "币安官方公告：Security Incident Update（2026-10-30）",
    sourceUrl: BINANCE_OFFICIAL,
    sources: [
      { name: "币安官方公告：Security Incident Update（2026-10-30）", url: BINANCE_OFFICIAL },
      { name: "币安官方公告：Recovery Update #3（2026-10-31）", url: "https://www.binance.com/en/support/announcement/detail/1fdf1f61559c401da0435895ffcccb62" },
      { name: "币安官方公告：Recovery Update #4，分阶段恢复提币（2026-11-01）", url: "https://www.binance.com/en/support/announcement/detail/73911fb819b240f88b88256bdd318eda" },
      { name: "CNBC：Binance hack, $6.3 billion impacted", url: "https://www.cnbc.com/2026/10/29/circle-tether-freeze-funds-impacted-by-potential-binance-security-issue.html" },
      { name: "Decrypt：TRM and Chainalysis tie the Binance hack to TraderTraitor", url: "https://decrypt.co/382224/trm-and-chainalysis-tie-6-4b-binance-hack-to-north-koreas-trader-traitor" },
    ],
  },
];

type Measure = { ratio: number; windowLabel: string; windowKey: "plus_1h" | "utc_day"; windowRange: string; note: string; sourceUrl: string };

async function measureDay(utcDate: string): Promise<Measure | null> {
  const start = DateTime.fromISO(utcDate, { zone: "utc" });
  const url = `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&startTime=${start.toMillis()}&limit=1`;
  const payload = await fetchJson(url);
  const row = Array.isArray(payload) ? (payload[0] as unknown[] | undefined) : undefined;
  if (!row || Number(row[0]) !== start.toMillis()) return null;
  const open = Number(row[1]);
  const close = Number(row[4]);
  if (!Number.isFinite(open) || !Number.isFinite(close) || open <= 0) return null;
  const next = start.plus({ days: 1 }).toISODate() as string;
  return {
    ratio: (close - open) / open,
    windowKey: "utc_day",
    windowLabel: "当天（UTC）",
    windowRange: `${utcDate} 00:00 → ${next} 00:00（UTC），即北京时间 ${utcDate} 08:00 → ${next} 08:00`,
    note: "按币安 BTCUSDT 日 K 线，UTC 当天的开盘价到收盘价。没有确切钟点、影响持续，所以按天看。",
    sourceUrl: url,
  };
}

async function measureHour(utcIso: string): Promise<Measure | null> {
  const start = DateTime.fromISO(utcIso, { zone: "utc" });
  const startMs = start.toMillis();
  const endMs = start.plus({ hours: 1 }).toMillis();
  const url = `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1m&startTime=${startMs}&endTime=${endMs + 60_000}&limit=80`;
  const payload = await fetchJson(url);
  if (!Array.isArray(payload)) return null;
  const bars = payload.map((item) => ({ t: Number((item as unknown[])[0]), open: Number((item as unknown[])[1]) }));
  const first = bars.find((bar) => Math.abs(bar.t - startMs) <= 90_000);
  const last = bars.find((bar) => Math.abs(bar.t - endMs) <= 90_000);
  if (!first || !last || first.open <= 0) return null;
  return {
    ratio: (last.open - first.open) / first.open,
    windowKey: "plus_1h",
    windowLabel: "事件后 1 小时",
    windowRange: `${start.toFormat("yyyy-MM-dd HH:mm")} → ${start.plus({ hours: 1 }).toFormat("yyyy-MM-dd HH:mm")}（UTC）`,
    note: "按币安 BTCUSDT 1 分钟 K 线的开盘价，从官方给出的事件时刻到 1 小时后。",
    sourceUrl: url,
  };
}

function catalogEventFor(item: Candidate): CatalogEvent {
  const beijingDate = item.utcDate;
  const notes = [
    item.exactUtc
      ? "窗口：官方给出确切时刻，看事件后 1 小时，门槛 3%。价格是该窗口里看到的涨跌，不表示由这件事导致。"
      : "窗口：没有确切钟点、影响持续，按 UTC 当天看比特币日线开盘到收盘，门槛 3%。价格是该窗口里看到的涨跌，不表示由这件事导致。",
    ...item.sources.map((source) => `来源｜${source.name}｜${source.url}`),
  ].join("\n");
  return {
    id: item.id,
    title: item.title,
    category: "crypto",
    importance: "red",
    beijingDate,
    beijingTime: null,
    usDate: item.utcDate,
    usTime: null,
    summary: item.summary,
    expectationKind: "none",
    marketScope: "crypto",
    symbol: null,
    sourceName: item.sourceName,
    sourceUrl: item.sourceUrl,
    notes,
    hasMaxPain: false,
    status: "dated",
    provisionalThreshold: false,
  };
}

/* ---------- 自动发现 ---------- */

const LLAMA_HACKS = "https://api.llama.fi/hacks";
const LARGE_CEX = /^(binance|bitget|coinbase|okx|bybit)\b/i;
const LOOKBACK_DAYS = 45;
const NEWS_OUTLETS = new Set([
  "CNBC", "Reuters", "Bloomberg", "The New York Times", "The Wall Street Journal", "Financial Times", "The Guardian", "BBC", "Associated Press",
  "Decrypt", "CoinDesk", "The Block", "WIRED", "Fortune", "Forbes",
]);
const HACK_WORDS = /hack|breach|exploit|stolen|steal|theft|heist|unauthori[sz]ed|security incident|drain/i;
const EXCHANGE_NAMES: Record<string, string> = { binance: "币安", bitget: "Bitget", coinbase: "Coinbase", okx: "OKX", bybit: "Bybit" };

type LlamaHack = { date: number; name: string; amount: number | null; targetType: string | null; description: string | null };
type NewsItem = { outlet: string; title: string; link: string; at: number };

function readLlama(payload: unknown): LlamaHack[] | null {
  if (!Array.isArray(payload)) return null;
  const rows: LlamaHack[] = [];
  for (const item of payload) {
    const row = item as Record<string, unknown>;
    if (typeof row.date !== "number" || typeof row.name !== "string") continue;
    rows.push({
      date: row.date,
      name: row.name,
      amount: typeof row.amount === "number" ? row.amount : null,
      targetType: typeof row.targetType === "string" ? row.targetType : null,
      description: typeof row.description === "string" ? row.description : null,
    });
  }
  return rows;
}

export function parseNewsRss(xml: string): NewsItem[] {
  const items: NewsItem[] = [];
  for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const body = match[1];
    const title = /<title>([\s\S]*?)<\/title>/.exec(body)?.[1];
    const link = /<link>([\s\S]*?)<\/link>/.exec(body)?.[1];
    const pub = /<pubDate>([\s\S]*?)<\/pubDate>/.exec(body)?.[1];
    const outlet = /<source[^>]*>([\s\S]*?)<\/source>/.exec(body)?.[1];
    if (!title || !link || !pub || !outlet) continue;
    const at = Date.parse(pub);
    if (!Number.isFinite(at)) continue;
    const clean = (value: string) => value.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
    items.push({ outlet: clean(outlet), title: clean(title), link: clean(link), at });
  }
  return items;
}

/** 确认：至少一家已知媒体的标题同时点名这家交易所和被盗字眼，发布时间在事件日前 1 天到后 14 天内。 */
export function confirmingNews(items: NewsItem[], exchange: string, utcDate: string): NewsItem[] {
  const day = DateTime.fromISO(utcDate, { zone: "utc" });
  const from = day.minus({ days: 1 }).toMillis();
  const to = day.plus({ days: 15 }).toMillis();
  const seen = new Set<string>();
  const hits: NewsItem[] = [];
  for (const item of items) {
    if (!NEWS_OUTLETS.has(item.outlet)) continue;
    if (item.at < from || item.at > to) continue;
    if (!new RegExp(`\\b${exchange}\\b`, "i").test(item.title) || !HACK_WORDS.test(item.title)) continue;
    if (seen.has(item.outlet)) continue;
    seen.add(item.outlet);
    hits.push(item);
    if (hits.length >= 5) break;
  }
  return hits;
}

function usdText(amount: number | null): string {
  if (amount == null || amount <= 0) return "金额汇总站没有记录";
  if (amount >= 1e8) return `约 ${Number((amount / 1e8).toFixed(2))} 亿美元`;
  if (amount >= 1e4) return `约 ${Number((amount / 1e4).toFixed(1))} 万美元`;
  return `约 ${Math.round(amount)} 美元`;
}

export async function discoverBlackSwans(log: string[]): Promise<void> {
  const payload = await fetchJson(LLAMA_HACKS, {}, { timeoutMs: 30000, retries: 1 });
  const rows = readLlama(payload);
  if (!rows) {
    log.push("被盗事件发现：DefiLlama 汇总没有取到，这一轮不发现新线索。");
    return;
  }
  const today = DateTime.utc().startOf("day");
  const found = rows.filter((row) => {
    if (row.targetType !== "CEX" || !LARGE_CEX.test(row.name)) return false;
    const day = DateTime.fromSeconds(row.date, { zone: "utc" }).startOf("day");
    return day >= today.minus({ days: LOOKBACK_DAYS }) && day < today;
  });
  if (found.length === 0) {
    log.push(`被盗事件发现：最近 ${LOOKBACK_DAYS} 天里，汇总站没有记录币安、Bitget、Coinbase、OKX、Bybit 的被盗事件。`);
    return;
  }
  for (const row of found) {
    const key = (LARGE_CEX.exec(row.name)?.[1] ?? row.name).toLowerCase();
    const exchange = EXCHANGE_NAMES[key] ?? row.name;
    const utcDate = DateTime.fromSeconds(row.date, { zone: "utc" }).toISODate() as string;
    const id = `hack-${key}-${utcDate}`;
    const title = `${exchange}交易所被盗事件`;
    if (getEvent(id)) continue;
    const known = getBlackSwanCandidate(id);
    if (known && known.status !== "pending") continue;

    const news = await fetchText(
      `https://news.google.com/rss/search?q=${encodeURIComponent(`${key} hack`)}%20when:60d&hl=en-US&gl=US&ceid=US:en`,
      { accept: "application/xml,text/xml;q=0.9,*/*;q=0.8" },
      { timeoutMs: 20000, retries: 1 },
    );
    const hits = news.ok ? confirmingNews(parseNewsRss(news.body), key, utcDate) : [];
    if (hits.length === 0) {
      saveBlackSwanCandidate({
        id, exchange, title, utcDate, status: "pending", sourceUrl: LLAMA_HACKS,
        detail: `汇总站记录了这件事，但没有在已知媒体里找到点名这家交易所的报道标题，也没有官方公告可核，先不上日历。${news.ok ? "" : "（新闻检索本轮没有取到）"}`,
      });
      log.push(`${title}（${utcDate}）：汇总站有记录，但还没有可核的官方公告或已知媒体报道，放进待核对线索，不上日历。`);
      continue;
    }
    const measured = await measureDay(utcDate);
    if (!measured) {
      saveBlackSwanCandidate({
        id, exchange, title, utcDate, status: "pending", sourceUrl: hits[0].link,
        detail: "已有媒体报道，但这一天的比特币日线没有取到，先不上日历。",
      });
      log.push(`${title}（${utcDate}）：比特币日线没有取到，放进待核对线索，不上日历。`);
      continue;
    }
    if (Math.abs(measured.ratio) < BTC_MOVE_THRESHOLD) {
      saveBlackSwanCandidate({
        id, exchange, title, utcDate, status: "below_threshold", sourceUrl: hits[0].link,
        detail: `当天（UTC）比特币 ${formatPct(measured.ratio)}，低于 3%，不列入。`,
      });
      log.push(`${title}（${utcDate}）：当天（UTC）${formatPct(measured.ratio)}，低于 3%，不列入。`);
      continue;
    }
    const outlets = hits.map((item) => item.outlet).join("、");
    const summary =
      `${utcDate}（UTC 日）${exchange}发生被盗事件，汇总站记录的涉及金额${usdText(row.amount)}。` +
      `${outlets}等已知媒体报道了这件事，链接见来源。` +
      (row.description ? `汇总站对经过的原文描述（英文，未改写）：“${row.description.replace(/\s+/g, " ").trim()}”。` : "") +
      "这段简介由脚本自动整理，只含汇总站记录的金额、原文摘录和媒体来源。";
    const event: CatalogEvent = {
      ...catalogEventFor({
        id, exchange, title, utcDate, exactUtc: null, summary,
        sourceName: `${hits[0].outlet} 报道（经 Google 新闻转址）`, sourceUrl: hits[0].link,
        sources: [
          ...hits.map((item) => ({ name: `${item.outlet}：${item.title}（经 Google 新闻转址）`, url: item.link })),
          { name: "DefiLlama 被盗事件汇总（只用于发现线索与金额）", url: LLAMA_HACKS },
        ],
      }),
    };
    insertEvent(event);
    appendObservation({
      eventId: id, instrument: "BTC", windowKey: measured.windowKey, windowLabel: measured.windowLabel,
      windowRange: measured.windowRange, valueText: formatPct(measured.ratio), sourceUrl: measured.sourceUrl, note: measured.note,
    });
    saveBlackSwanCandidate({
      id, exchange, title, utcDate, status: "listed", sourceUrl: hits[0].link,
      detail: `已确认（${outlets}），当天（UTC）${formatPct(measured.ratio)}，达到 3%，已列入并标红。`,
    });
    log.push(`${title}（${utcDate}）：已有媒体确认（${outlets}），当天（UTC）${formatPct(measured.ratio)}，达到 3%，自动列入日历并标红。`);
  }
}

export async function collectBlackSwans(log: string[]): Promise<void> {
  log.push("交易所被盗：先看人工核对过的已确认事件，再从 DefiLlama 汇总里发现新线索。有确切时刻看 1 小时，没有就看 UTC 当天；比特币波动达到 3% 且有官方或已知媒体确认才列入并标红，其余只留在待核对线索里，不上日历。");
  for (const item of BLACK_SWAN_CANDIDATES) {
    if (getEvent(item.id)) {
      saveBlackSwanCandidate({ id: item.id, exchange: item.exchange, title: item.title, utcDate: item.utcDate, status: "listed", sourceUrl: item.sourceUrl, detail: "已列入日历。" });
      continue;
    }
    const known = getBlackSwanCandidate(item.id);
    if (known && known.status === "below_threshold") continue;
    const measured = item.exactUtc ? await measureHour(item.exactUtc) : await measureDay(item.utcDate);
    if (!measured) {
      log.push(`${item.title}：比特币行情没有取到，先不列入，也不编数字。`);
      continue;
    }
    if (Math.abs(measured.ratio) < BTC_MOVE_THRESHOLD) {
      saveBlackSwanCandidate({
        id: item.id, exchange: item.exchange, title: item.title, utcDate: item.utcDate, status: "below_threshold", sourceUrl: item.sourceUrl,
        detail: `${measured.windowLabel}比特币 ${formatPct(measured.ratio)}，低于 3%，不列入。`,
      });
      log.push(`${item.title}：${measured.windowLabel}波动 ${formatPct(measured.ratio)}，低于 3%，不列入。`);
      continue;
    }
    insertEvent(catalogEventFor(item));
    if (!latestObservation(item.id, "BTC", measured.windowKey)) {
      appendObservation({
        eventId: item.id, instrument: "BTC", windowKey: measured.windowKey, windowLabel: measured.windowLabel,
        windowRange: measured.windowRange, valueText: formatPct(measured.ratio), sourceUrl: measured.sourceUrl, note: measured.note,
      });
    }
    saveBlackSwanCandidate({
      id: item.id, exchange: item.exchange, title: item.title, utcDate: item.utcDate, status: "listed", sourceUrl: item.sourceUrl,
      detail: `${measured.windowLabel}${formatPct(measured.ratio)}，达到 3%，已列入并标红。`,
    });
    log.push(`${item.title}：${measured.windowLabel}波动 ${formatPct(measured.ratio)}，达到 3%，列入日历并标为重大。`);
  }
  await discoverBlackSwans(log);
}
