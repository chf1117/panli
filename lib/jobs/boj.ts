import { spawnSync } from "node:child_process";
import { appendRelease, listEvents, listReleases } from "../db";
import { isoNow } from "../time";
import { fetchBytes, fetchText } from "./http";

/**
 * 日本央行议息结果：从日本央行官网「Statements on Monetary Policy」页面抓。
 * 声明正文里的「无担保隔夜拆借利率维持在约 X%」和表决票数，都是官方原文里的数字。
 * 是加息、降息还是维持，由本次和上一次会议声明里的利率相比得出，不靠别的来源。
 * 官网偶尔很慢，所以带重试；PDF 用 pdftotext 转文字。拿不到或解析不出就不写。
 */

const BASE = "https://www.boj.or.jp";
const INDEX = `${BASE}/en/mopo/mpmdeci/state_{year}/index.htm`;

type Row = { date: string; href: string; title: string };

const MONTHS: Record<string, string> = {
  Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", June: "06", Jun: "06", July: "07", Jul: "07", Aug: "08", Sept: "09", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
};

export function parseBojIndex(html: string): Row[] {
  const rows: Row[] = [];
  for (const match of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const row = match[1];
    const date = /(Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sept?|Oct|Nov|Dec)\.?(?:&nbsp;|\s)+(\d{1,2}),(?:&nbsp;|\s)+(\d{4})/.exec(row);
    const link = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(row);
    if (!date || !link) continue;
    const title = link[2].replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (/^\(Reference\)/i.test(title)) continue;
    if (!/Statement on Monetary Policy|Change in the Guideline for Money Market Operations/i.test(title)) continue;
    const month = MONTHS[date[1]];
    rows.push({ date: `${date[3]}-${month}-${date[2].padStart(2, "0")}`, href: link[1].startsWith("http") ? link[1] : `${BASE}${link[1]}`, title });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

export type BojStatement = { rate: number; voteText: string | null };

export function parseBojStatement(text: string): BojStatement | null {
  const flat = text.replace(/\s+/g, " ");
  const rate = /uncollateralized overnight call rate to remain at around ([0-9.]+) percent/i.exec(flat);
  if (!rate) return null;
  const rateValue = Number(rate[1]);
  if (!Number.isFinite(rateValue)) return null;
  let voteText: string | null = null;
  const majority = /(\d+)-(\d+) majority vote/i.exec(flat);
  if (majority) voteText = `表决 ${majority[1]} 比 ${majority[2]}`;
  else if (/unanimous vote/i.test(flat)) voteText = "一致通过";
  return { rate: rateValue, voteText };
}

async function statementText(href: string): Promise<string | null> {
  if (/\.pdf$/i.test(href)) {
    const file = await fetchBytes(href, { timeoutMs: 45000, retries: 3 });
    if (!file.ok || !file.bytes) return null;
    const run = spawnSync("pdftotext", ["-layout", "-", "-"], { input: file.bytes, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
    return run.status === 0 ? run.stdout : null;
  }
  const page = await fetchText(href, {}, { timeoutMs: 45000, retries: 3 });
  return page.ok ? page.body.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ") : null;
}

function percent(value: number): string {
  return `${Number(value.toFixed(2))}%`;
}

export async function collectBojDecisions(log: string[]): Promise<void> {
  const today = isoNow().slice(0, 10);
  // 已经记下决定的会议不再重复去抓：官方声明公布后不会改，也省得每天反复下载慢速的 PDF。
  const events = listEvents().filter(
    (event) => event.id.startsWith("boj-") && event.usDate && event.usDate < today && listReleases(event.id).length === 0,
  );
  if (events.length === 0) {
    log.push("日本央行已过的会议都已记下决定，本轮不再抓取官网声明。");
    return;
  }
  const years = [...new Set(events.map((event) => (event.usDate as string).slice(0, 4)))];
  const rows: Row[] = [];
  for (const year of years) {
    const index = await fetchText(INDEX.replace("{year}", year), {}, { timeoutMs: 45000, retries: 3 });
    if (!index.ok) {
      log.push(`日本央行 ${year} 年声明目录没有打开（HTTP ${index.status}）。这一年的议息结果不写入。`);
      continue;
    }
    rows.push(...parseBojIndex(index.body));
  }
  const cache = new Map<string, BojStatement | null>();
  const read = async (row: Row): Promise<BojStatement | null> => {
    if (cache.has(row.href)) return cache.get(row.href) ?? null;
    const text = await statementText(row.href);
    const parsed = text ? parseBojStatement(text) : null;
    cache.set(row.href, parsed);
    return parsed;
  };
  let written = 0;
  for (const event of events) {
    const date = event.usDate as string;
    const row = rows.find((item) => item.date === date);
    if (!row) {
      log.push(`${event.id} 在日本央行声明目录里没有找到 ${date} 的声明。不写入。`);
      continue;
    }
    const current = await read(row);
    if (!current) {
      log.push(`${event.id} 的日本央行声明没有取到或没有解析出利率。不写入。${row.href}`);
      continue;
    }
    const previousRow = [...rows].reverse().find((item) => item.date < date);
    const previous = previousRow ? await read(previousRow) : null;
    let action: string;
    if (!previous) {
      action = `无担保隔夜拆借利率目标约 ${percent(current.rate)}`;
    } else if (Math.abs(current.rate - previous.rate) < 0.001) {
      action = `维持无担保隔夜拆借利率目标约 ${percent(current.rate)}`;
    } else {
      const bp = Math.round(Math.abs(current.rate - previous.rate) * 100);
      action = `${current.rate > previous.rate ? "加息" : "降息"} ${bp} 个基点，无担保隔夜拆借利率目标至约 ${percent(current.rate)}`;
    }
    const valueText = current.voteText ? `${action}（${current.voteText}）` : action;
    const last = listReleases(event.id).at(-1);
    if (last && last.valueText === valueText) {
      log.push(`日本央行决定没有变化：${event.id} ${valueText}`);
      continue;
    }
    appendRelease({
      eventId: event.id,
      summary: previous
        ? `摘自日本央行官网公布的货币政策声明；加息、降息或维持，是和上一次会议声明里的利率相比得出。`
        : "摘自日本央行官网公布的货币政策声明。",
      valueText,
      sourceUrl: row.href,
    });
    written += 1;
    log.push(`已追加日本央行决定：${event.id} ${valueText}`);
  }
  log.push(`已过的日本央行会议，本轮新写入决定 ${written} 条。来源是日本央行官网声明。`);
}
