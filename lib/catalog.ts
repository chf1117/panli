import { lastWeekday } from "./market";
import type { CatalogEvent, WatchItem } from "./types";
import { formatClockLine, fromNewYork, fromUtc } from "./time";

const BLS_CPI = "https://www.bls.gov/schedule/news_release/cpi.htm";
const BLS_2026 = "https://www.bls.gov/schedule/2026/home.htm";
const BLS_SEP = "https://www.bls.gov/schedule/2026/09_sched.htm";
const BLS_NFP = "https://www.bls.gov/schedule/news_release/empsit.htm";
const BEA_2026 = "https://www.bea.gov/news/schedule/full";
const BEA_2027 = "https://www.bea.gov/news/schedule/next-year";
const FED = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm";
const FED_2027 = "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm";
const BOJ = "https://www.boj.or.jp/en/mopo/mpmsche_minu/";
const DERIBIT = "https://support.deribit.com/hc/en-us/articles/25944688876957-Contract-Introduction-Policy";
const SPACEX_IR =
  "https://ir.spacex.com/updates/releases-details/2026/Space-Exploration-Technologies-Corp--Announces-Closing-of-Initial-Public-Offering-Including-Full-Exercise-of-Underwriters-Option-to-Purchase-Additional-Shares-2026-RgoR-Y1Vwh/default.aspx";


export const WATCHLIST: WatchItem[] = [
  { symbol: "NVDA", name: "英伟达", nameEn: "NVIDIA", listing: "listed", trackPrice: true, note: "自选。财报日期未核实前不排进月历格子。" },
  { symbol: "AAPL", name: "苹果", nameEn: "Apple", listing: "listed", trackPrice: true, note: "自选。财报日期未核实前不排进月历格子。" },
  { symbol: "MSFT", name: "微软", nameEn: "Microsoft", listing: "listed", trackPrice: true, note: "自选。财报日期未核实前不排进月历格子。" },
  { symbol: "GOOGL", name: "谷歌", nameEn: "Alphabet", listing: "listed", trackPrice: true, note: "自选。财报日期未核实前不排进月历格子。" },
  { symbol: "AMZN", name: "亚马逊", nameEn: "Amazon", listing: "listed", trackPrice: true, note: "自选。财报日期未核实前不排进月历格子。" },
  { symbol: "META", name: "Meta", nameEn: "Meta", listing: "listed", trackPrice: true, note: "自选。财报日期未核实前不排进月历格子。" },
  { symbol: "AVGO", name: "博通", nameEn: "Broadcom", listing: "listed", trackPrice: true, note: "自选。财报日期未核实前不排进月历格子。" },
  { symbol: "TSM", name: "台积电", nameEn: "TSMC", listing: "listed", trackPrice: true, note: "自选，代码为美国存托凭证。财报日期未核实前不排进月历格子。" },
  { symbol: "AMD", name: "超威半导体", nameEn: "AMD", listing: "listed", trackPrice: true, note: "自选。财报日期未核实前不排进月历格子。" },
  { symbol: "TSLA", name: "特斯拉", nameEn: "Tesla", listing: "listed", trackPrice: true, note: "自选。财报日期未核实前不排进月历格子。" },
  { symbol: "COIN", name: "Coinbase", nameEn: "Coinbase", listing: "listed", trackPrice: true, note: "自选。不包含 MARA 与 Riot。" },
  { symbol: "MSTR", name: "Strategy", nameEn: "Strategy", listing: "listed", trackPrice: true, note: "自选，代码 MSTR。不包含 MARA 与 Riot。" },
  { symbol: "PLTR", name: "Palantir", nameEn: "Palantir", listing: "listed", trackPrice: true, note: "自选。财报日期未核实前不排进月历格子。" },
  {
    symbol: "SPCX",
    name: "SpaceX",
    nameEn: "SpaceX",
    listing: "listed",
    trackPrice: true,
    note: "2026年6月12日起以 SPCX 在纳斯达克交易。价格只有采集任务解析成功后才显示。",
  },
  {
    symbol: "OPENAI",
    name: "OpenAI",
    nameEn: "OpenAI",
    listing: "private",
    trackPrice: false,
    note: "未上市。只记事件，不记自家股价。",
  },
];

function dataEvent(input: {
  id: string;
  title: string;
  usDate: string;
  summary: string;
  sourceName: string;
  sourceUrl: string;
  notes: string;
}): CatalogEvent {
  const bj = fromNewYork(input.usDate, "08:30");
  const clock = formatClockLine({
    beijingDate: bj.date,
    beijingTime: bj.time,
    usDate: input.usDate,
    usTime: "08:30",
  });
  return {
    id: input.id,
    title: input.title,
    category: "macro",
    importance: "red",
    beijingDate: bj.date,
    beijingTime: bj.time,
    usDate: input.usDate,
    usTime: "08:30",
    summary: `${input.summary}${clock}。`,
    expectationKind: "data_consensus",
    marketScope: "macro_crypto",
    symbol: null,
    sourceName: input.sourceName,
    sourceUrl: input.sourceUrl,
    notes: input.notes,
    hasMaxPain: false,
    status: "dated",
    provisionalThreshold: false,
  };
}

function refId(kind: string, ref: string): string {
  return `${kind}-ref-${ref}`;
}

const CPI: Array<[string, string, string]> = [
  ["2026-08", "2026-09-11", BLS_SEP],
  ["2026-09", "2026-10-14", BLS_2026],
  ["2026-10", "2026-11-10", BLS_CPI],
  ["2026-11", "2026-12-10", BLS_CPI],
  ["2026-12", "2027-01-13", BLS_CPI],
  ["2027-01", "2027-02-11", BLS_CPI],
  ["2027-02", "2027-03-10", BLS_CPI],
  ["2027-03", "2027-04-13", BLS_CPI],
  ["2027-04", "2027-05-12", BLS_CPI],
  ["2027-05", "2027-06-10", BLS_CPI],
];

const NFP: Array<[string, string, string]> = [
  ["2026-08", "2026-09-04", BLS_SEP],
  ["2026-09", "2026-10-02", BLS_2026],
  ["2026-10", "2026-11-06", BLS_NFP],
  ["2026-11", "2026-12-04", BLS_NFP],
  ["2026-12", "2027-01-08", BLS_NFP],
  ["2027-01", "2027-02-05", BLS_NFP],
  ["2027-02", "2027-03-05", BLS_NFP],
  ["2027-03", "2027-04-02", BLS_NFP],
  ["2027-04", "2027-05-07", BLS_NFP],
  ["2027-05", "2027-06-04", BLS_NFP],
];

const PCE: Array<[string, string, string, boolean]> = [
  ["2026-08", "2026-09-30", BEA_2026, true],
  ["2026-09", "2026-10-29", BEA_2026, true],
  ["2026-10", "2026-11-25", BEA_2026, false],
  ["2026-11", "2026-12-23", BEA_2026, true],
  ["2026-12", "2027-01-28", BEA_2027, true],
  ["2027-01", "2027-02-25", BEA_2027, true],
  ["2027-02", "2027-03-31", BEA_2027, true],
  ["2027-03", "2027-04-29", BEA_2027, true],
  ["2027-04", "2027-05-27", BEA_2027, true],
  ["2027-05", "2027-06-25", BEA_2027, true],
];

function monthName(ref: string): string {
  const [year, month] = ref.split("-");
  return `${year}年${Number(month)}月`;
}

function buildMacro(): CatalogEvent[] {
  const events: CatalogEvent[] = [];
  for (const [ref, usDate, sourceUrl] of CPI) {
    events.push(
      dataEvent({
        id: refId("cpi", ref),
        title: `美国 CPI（${monthName(ref)}）`,
        usDate,
        summary: `美国劳工统计局公布的消费者价格指数，覆盖 ${monthName(ref)}。`,
        sourceName: "美国劳工统计局 CPI 发布日程",
        sourceUrl,
        notes: "",
      }),
    );
  }
  for (const [ref, usDate, sourceUrl] of NFP) {
    events.push(
      dataEvent({
        id: refId("nfp", ref),
        title: `美国就业形势（${monthName(ref)}）`,
        usDate,
        summary: `美国劳工统计局《就业形势》报告，含非农就业，覆盖 ${monthName(ref)}。`,
        sourceName: "美国劳工统计局就业形势发布日程",
        sourceUrl,
        notes: "",
      }),
    );
  }
  for (const [ref, usDate, sourceUrl, gdpSameMorning] of PCE) {
    const sameDay = gdpSameMorning
      ? "已核对的经济分析局日程上，同一早晨另有 GDP 发布，本日历不收录。"
      : "";
    events.push(
      dataEvent({
        id: refId("pce", ref),
        title: `美国个人收入与支出（${monthName(ref)}，含 PCE）`,
        usDate,
        summary: `美国经济分析局个人收入与支出，覆盖 ${monthName(ref)}，其中包含 PCE 物价。`,
        sourceName: "美国经济分析局发布日程",
        sourceUrl,
        notes: sameDay,
      }),
    );
  }
  return events;
}

const FOMC: Array<{ usDate: string; sep: boolean | null; sourceUrl: string; tentative: boolean }> = [
  { usDate: "2026-09-16", sep: true, sourceUrl: FED, tentative: false },
  { usDate: "2026-10-28", sep: false, sourceUrl: FED, tentative: false },
  { usDate: "2026-12-09", sep: true, sourceUrl: FED, tentative: false },
  { usDate: "2027-01-27", sep: null, sourceUrl: FED_2027, tentative: true },
  { usDate: "2027-03-17", sep: null, sourceUrl: FED_2027, tentative: true },
  { usDate: "2027-04-28", sep: null, sourceUrl: FED_2027, tentative: true },
  { usDate: "2027-06-09", sep: null, sourceUrl: FED_2027, tentative: true },
];

function buildFomc(): CatalogEvent[] {
  return FOMC.map((meeting) => {
    const bj = fromNewYork(meeting.usDate, "14:00");
    const clock = formatClockLine({
      beijingDate: bj.date,
      beijingTime: bj.time,
      usDate: meeting.usDate,
      usTime: "14:00",
    });
    const facts: string[] = [];
    if (meeting.tentative) {
      facts.push("美联储写明，这个日期在前一次会议确认前仍是暂定。");
    }
    if (meeting.sep === true) {
      facts.push("美联储日程把这次标为附带经济预测摘要的会议。");
    } else if (meeting.sep === false) {
      facts.push("美联储日程没有把这次标为经济预测摘要会议。");
    }
    return {
      id: `fomc-${meeting.usDate}`,
      title: "美联储议息决议",
      category: "macro",
      importance: "red",
      beijingDate: bj.date,
      beijingTime: bj.time,
      usDate: meeting.usDate,
      usTime: "14:00",
      summary: `联邦公开市场委员会公布政策决定。${clock}。`,
      expectationKind: "rate_path",
      marketScope: "macro_crypto",
      symbol: null,
      sourceName: "美国联邦储备委员会",
      sourceUrl: meeting.sourceUrl,
      notes: facts.join(""),
      hasMaxPain: false,
      status: "dated",
      provisionalThreshold: false,
    } satisfies CatalogEvent;
  });
}

const BOJ_DAYS = ["2026-09-18", "2026-10-30", "2026-12-18", "2027-01-22", "2027-03-18", "2027-04-28", "2027-06-11"];

function buildBoj(): CatalogEvent[] {
  return BOJ_DAYS.map((day) => ({
    id: `boj-${day}`,
    title: "日本银行货币政策决定会合",
    category: "macro",
    importance: "orange",
    beijingDate: day,
    beijingTime: null,
    usDate: day,
    usTime: null,
    summary: `北京时间 ${day.slice(0, 4)}年${Number(day.slice(5, 7))}月${Number(day.slice(8, 10))}日，钟点尚未记录。这是会合的第二天，决定通常在这一天公布。日本银行页面没有给出可引用的钟点。`,
    expectationKind: "rate_path",
    marketScope: "macro_crypto",
    symbol: null,
    sourceName: "日本银行货币政策决定会合日程",
    sourceUrl: BOJ,
    notes: "钟点尚未记录，因此不计算从公布瞬间起的涨跌。",
    hasMaxPain: false,
    status: "dated",
    provisionalThreshold: false,
  }));
}

const QUARTERS: Array<[number, number]> = [
  [2026, 9],
  [2026, 12],
  [2027, 3],
  [2027, 6],
];

function buildBtcExpiry(): CatalogEvent[] {
  return QUARTERS.map(([year, month]) => {
    const utcDate = lastWeekday(year, month, 5);
    const bj = fromUtc(utcDate, "08:00");
    return {
      id: `btc-opex-${year}-${String(month).padStart(2, "0")}`,
      title: "比特币季度期权到期",
      category: "crypto",
      importance: "yellow",
      beijingDate: bj.date,
      beijingTime: bj.time,
      usDate: utcDate,
      usTime: null,
      summary: `Deribit 季度期权在季末最后一个周五到期。${formatClockLine({ beijingDate: bj.date, beijingTime: bj.time, usDate: null, usTime: null })}（对应 UTC 08:00）。最大痛点有可核对的免费来源才写入，否则保持尚未记录。`,
      expectationKind: "none",
      marketScope: "macro_crypto",
      symbol: null,
      sourceName: "Deribit 合约引入规则",
      sourceUrl: DERIBIT,
      notes:
        "只采集比特币季度到期，不采集美股期权。先标关注。最大痛点要等有可核对的免费来源再追加，采不到就留空，不预填。事后若比特币 1 小时波动低于 3%，保持关注并注明影响有限，不标红；达到 3% 则标重大。波动还没记下来时维持关注，不写成影响有限。美股若当天休市，纳斯达克记休市，不记 0。",
      hasMaxPain: true,
      status: "dated",
      provisionalThreshold: true,
    } satisfies CatalogEvent;
  });
}

function buildListingsAndUndated(): CatalogEvent[] {
  const ipo = fromNewYork("2026-06-12", "09:30");
  const spacex: CatalogEvent = {
    id: "spacex-ipo-2026-06-12",
    title: "SpaceX 开始交易（SPCX）",
    category: "earnings",
    importance: "orange",
    beijingDate: ipo.date,
    beijingTime: ipo.time,
    usDate: "2026-06-12",
    usTime: "09:30",
    summary: `SpaceX 的 A 类普通股在纳斯达克开始交易，代码 SPCX。${formatClockLine({ beijingDate: ipo.date, beijingTime: ipo.time, usDate: "2026-06-12", usTime: "09:30" })}。时刻取常规开盘，不是逐笔第一笔。发行价和首日涨跌尚未记录。`,
    expectationKind: "none",
    marketScope: "stock",
    symbol: "SPCX",
    sourceName: "SpaceX 投资者关系新闻稿",
    sourceUrl: SPACEX_IR,
    notes: "这件事早于默认窗口，仍保留在库里。价格观察只记 SPCX，不记纳斯达克。数字要等采集任务写入。",
    hasMaxPain: false,
    status: "dated",
    provisionalThreshold: false,
  };
  const earnings = WATCHLIST.filter((item) => item.listing === "listed").map(
    (item): CatalogEvent => ({
      id: `earnings-undated-${item.symbol}`,
      title: `${item.name}财报`,
      category: "earnings",
      importance: "orange",
      beijingDate: null,
      beijingTime: null,
      usDate: null,
      usTime: null,
      summary: `${item.name}（${item.symbol}）的下一期财报日期还没有从公司投资者关系页面核实。`,
      expectationKind: "data_consensus",
      marketScope: "stock",
      symbol: item.symbol,
      sourceName: "尚未记录",
      sourceUrl: null,
      notes: "日期补上之前不出现在月历格子里。共识每股收益尚未记录。价格只观察这只股票，不观察纳斯达克。",
      hasMaxPain: false,
      status: "undated",
      provisionalThreshold: false,
    }),
  );
  const openai: CatalogEvent = {
    id: "openai-undated",
    title: "OpenAI 公开事件",
    category: "earnings",
    importance: "yellow",
    beijingDate: null,
    beijingTime: null,
    usDate: null,
    usTime: null,
    summary: "OpenAI 未上市。只在核实到公开事件的日期后排期，不记自家股价。",
    expectationKind: "none",
    marketScope: "stock",
    symbol: "OPENAI",
    sourceName: "尚未记录",
    sourceUrl: null,
    notes: "目前没有已核实的日期。不因为缺少股价而填 0。",
    hasMaxPain: false,
    status: "undated",
    provisionalThreshold: false,
  };
  return [spacex, ...earnings, openai];
}

export function buildCatalog(): CatalogEvent[] {
  return [
    ...buildMacro(),
    ...buildFomc(),
    ...buildBoj(),
    ...buildBtcExpiry(),
    ...buildListingsAndUndated(),
  ];
}
