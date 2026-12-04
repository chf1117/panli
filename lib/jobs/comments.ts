import { appendCommentIfChanged, listEvents, listReleases } from "../db";
import { fetchText } from "./http";

/**
 * 公布评论只采集已发布、且能核到来源链接的英文原句。
 * 币安财经日历页在这台机器上被 AWS WAF 挡住（HTTP 202），公开 API 文档也没有日历接口，所以这里不用币安。
 * 目前可核对的是 CNBC 对已公布数据的市场反应记述。对不上原文的不写，也不译成中文，页面显示「评论尚未记录」。
 */
const ARTICLES: Array<{ eventId: string; url: string; titleHint: string; quote: RegExp }> = [
  {
    eventId: "nfp-ref-2026-10",
    url: "https://www.cnbc.com/2026/11/06/jobs-report-october-2026.html",
    titleHint: "165,000",
    quote: /Market reaction otherwise was muted, with a mixed picture on stock market futures heading into the open\. Treasury yields were higher across the board\./,
  },
  {
    eventId: "cpi-ref-2026-10",
    url: "https://www.cnbc.com/2026/11/10/cpi-inflation-report-october-2026.html",
    titleHint: "Consumer prices rose 0.4%",
    quote: /Stocks fell following the release, while Treasury yields jumped\./,
  },
  {
    eventId: "pce-ref-2026-10",
    url: "https://www.cnbc.com/2026/11/25/pce-inflation-report-october-2026.html",
    titleHint: "3.8%",
    quote: /Stock market futures added to losses following the release, while Treasury yields also were sharply lower\./,
  },
  {
    eventId: "fomc-2026-10-28",
    url: "https://www.cnbc.com/2026/10/28/fed-interest-rate-decision-october-2026.html",
    titleHint: "holds rates steady",
    quote: /Following the decision, the S&P 500 held on to its gains\s*\./,
  },
];

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#(?:x27|39);/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x2[fF];/g, "/")
    .replace(/&#\d+;/g, " ")
    .replace(/&#x[0-9a-fA-F]+;/g, " ");
}

function plainText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

/** 只返回正文里核对到的英文原句，不翻译。空格按正文折叠，句号前多余空格去掉。 */
function extractComment(article: (typeof ARTICLES)[number], text: string): string | null {
  const match = article.quote.exec(text);
  if (!match) return null;
  return match[0].replace(/\s+\./g, ".").replace(/\s+/g, " ").trim();
}

export async function collectReleaseComments(log: string[]): Promise<void> {
  log.push("公布评论：币安日历页被 WAF 挡住，也没有找到可调用的公开日历接口。本轮从 CNBC 已核对的报道里摘市场反应的英文原句，不译成中文。对不上原文的不写。");
  const events = new Map(listEvents().map((event) => [event.id, event]));
  let written = 0;
  const missing: string[] = [];
  for (const event of events.values()) {
    if (event.expectationKind === "none") continue;
    const released = listReleases(event.id).length > 0;
    const article = ARTICLES.find((item) => item.eventId === event.id);
    if (!released) continue;
    if (!article) {
      missing.push(event.id);
      continue;
    }
    const page = await fetchText(article.url);
    if (!page.ok) {
      log.push(`${event.id} 的评论来源没有打开（HTTP ${page.status}）。${article.url}`);
      continue;
    }
    const text = plainText(page.body);
    if (article.titleHint && !text.includes(article.titleHint) && !text.includes(article.titleHint.replace(/,/g, ""))) {
      log.push(`${event.id} 打开了 ${article.url}，但正文对不上这篇报道的关键语句，不写入评论。`);
      continue;
    }
    const comment = extractComment(article, text);
    if (!comment) {
      log.push(`${event.id} 打开了 ${article.url}，但没有解析到可引用的市场反应原句，不写入。`);
      continue;
    }
    const result = appendCommentIfChanged({
      eventId: event.id,
      text: comment,
      sourceName: "CNBC",
      sourceUrl: article.url,
    });
    if (result === "appended") written += 1;
    log.push(result === "appended" ? `已追加公布评论：${event.id} ${comment}` : `公布评论没有变化：${event.id}`);
  }
  if (missing.length > 0) {
    log.push(`这些已公布事件还没有可核对的评论文章，评论保持尚未记录：${missing.join("、")}。`);
  }
  log.push(`公布评论本轮新写入 ${written} 条。`);
}
