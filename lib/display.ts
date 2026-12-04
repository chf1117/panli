import type { ConsensusLine, EventRecord, ExpectationSnapshot, Observation, ReleaseComment, ReleaseRecord } from "./types";

/** CPI / PCE 只展示年率。库里已有的月率行不删，只是不拿来显示。 */
export function usesYearOverYearOnly(eventId: string): boolean {
  return eventId.startsWith("cpi-ref-") || eventId.startsWith("pce-ref-");
}

export function isMonthOverMonthLabel(label: string): boolean {
  return label.includes("月率");
}

export function displayConsensusLines(eventId: string, lines: ConsensusLine[]): ConsensusLine[] {
  if (!usesYearOverYearOnly(eventId)) return lines;
  return lines.filter((line) => !isMonthOverMonthLabel(line.label));
}

export function formatLineList(lines: ConsensusLine[]): string {
  return lines.map((line) => `${line.label} ${line.value}`).join("；");
}

/** 把「A 月率 0.3%；A 年率 3.4%」这类旧记录里的月率段去掉，用于展示。 */
export function displayJoinedText(eventId: string, text: string): string {
  if (!text || text === "尚未记录" || !usesYearOverYearOnly(eventId)) return text;
  const lines = displayConsensusLines(eventId, parseValueLines(text));
  return formatLineList(lines);
}

export function parseValueLines(text: string): ConsensusLine[] {
  return text
    .split("；")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const at = part.lastIndexOf(" ");
      return at > 0 ? { label: part.slice(0, at), value: part.slice(at + 1) } : { label: "公布值", value: part };
    });
}

export function mergeStats(
  forecasts: ConsensusLine[],
  actuals: ConsensusLine[],
): Array<{ label: string; forecast: string | null; actual: string | null }> {
  const rows: Array<{ label: string; forecast: string | null; actual: string | null }> = [];
  for (const line of forecasts) rows.push({ label: line.label, forecast: line.value, actual: null });
  for (const line of actuals) {
    const row = rows.find((item) => item.label === line.label);
    if (row) row.actual = line.value;
    else rows.push({ label: line.label, forecast: null, actual: line.value });
  }
  return rows;
}

function parseMove(valueText: string): number | null {
  const match = /^\s*([+-]?\d+(?:\.\d+)?)\s*%\s*$/.exec(valueText);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

export type StanceKind = "bull" | "bear" | "flat" | "mixed" | "closed" | "pending";

export type Stance = {
  kind: StanceKind;
  label: string;
  detail: string;
};

function observationStance(obs: Observation | undefined): Stance {
  if (!obs) return { kind: "pending", label: "尚未记录", detail: "还没有写入可核对的价格观察。" };
  if (obs.valueText.includes("休市")) return { kind: "closed", label: "休市", detail: obs.note };
  const move = parseMove(obs.valueText);
  if (move === null) return { kind: "pending", label: "尚未记录", detail: obs.note || "没有可核对的涨跌数字。" };
  const window = `${obs.windowLabel} ${obs.valueText}`;
  if (move > 0) return { kind: "bull", label: "利好", detail: window };
  if (move < 0) return { kind: "bear", label: "利空", detail: window };
  return { kind: "flat", label: "持平", detail: window };
}

/** 来源评论文本里，对美股方向是否有明确判断。没有就不强行写成利好或利空。 */
export function stanceFromComment(comment: ReleaseComment | null, instrument: "BTC" | "US"): Stance | null {
  if (!comment) return null;
  const text = comment.text;
  const cited = text.startsWith(comment.sourceName) ? text : `${comment.sourceName}：${text}`;
  if (instrument === "BTC") {
    if (/比特币|BTC/.test(text)) {
      if (/比特币[^。]{0,20}(跌|下跌|走低|回落)|BTC[^。]{0,20}(fell|drop|down)/i.test(text)) {
        return { kind: "bear", label: "利空", detail: cited };
      }
      if (/比特币[^。]{0,20}(涨|上涨|走高|升)|BTC[^。]{0,20}(rose|gain|up)/i.test(text)) {
        return { kind: "bull", label: "利好", detail: cited };
      }
    }
    return null;
  }
  if (/涨跌互现|反应平淡|反应偏平淡|互现|mixed picture|reaction otherwise was muted|market reaction.{0,60}muted/i.test(text)) {
    return { kind: "mixed", label: "涨跌互现", detail: cited };
  }
  if (/股市下跌|股票下跌|股市走低|期货[^。]{0,20}(下跌|跌幅|亏损|走低)|stocks fell|added to losses|stock market futures added to losses/i.test(text)) {
    return { kind: "bear", label: "利空", detail: cited };
  }
  if (/股市上涨|股票上涨|股市走高|继续上涨|stocks rose|stocks gained|stock market (rose|rallied|gained)/i.test(text)) {
    return { kind: "bull", label: "利好", detail: cited };
  }
  return null;
}

export function btcStance(observations: Observation[], comment: ReleaseComment | null): Stance {
  const fromComment = stanceFromComment(comment, "BTC");
  if (fromComment) return fromComment;
  const obs = [...observations].reverse().find((item) => item.instrument === "BTC" && item.windowKey === "plus_1h");
  return observationStance(obs);
}

export function usStockStance(observations: Observation[], comment: ReleaseComment | null): Stance {
  const fromComment = stanceFromComment(comment, "US");
  if (fromComment) return fromComment;
  const obs = [...observations].reverse().find((item) => item.instrument === "^IXIC" && item.windowKey === "us_cash_close");
  const stance = observationStance(obs);
  if (stance.kind === "pending" && comment) {
    return { kind: "pending", label: "尚未记录", detail: `${comment.sourceName}：${comment.text} 来源没有给出单向的利好或利空。` };
  }
  return stance;
}

export function directionForEvent(
  event: EventRecord,
  observations: Observation[],
  comment: ReleaseComment | null,
  snapshot: ExpectationSnapshot | null,
  release: ReleaseRecord | null,
): { forecast: string | null; actual: string | null; showNumbers: boolean; showStance: boolean; btc: Stance | null; us: Stance | null } {
  const forecast = forecastText(event, snapshot);
  const actual = actualText(event, release);
  const showNumbers = event.expectationKind !== "none" && Boolean(forecast || actual || snapshot || release);
  const showStance = Boolean(forecast || actual || release);
  const btc = event.marketScope === "macro_crypto" ? btcStance(observations, comment) : null;
  const us = event.marketScope === "macro_crypto" || event.marketScope === "stock" ? usStockStance(observations, comment) : null;
  return { forecast, actual, showNumbers, showStance, btc, us };
}

export function forecastText(event: EventRecord, snapshot: ExpectationSnapshot | null): string | null {
  if (!snapshot) return null;
  if (event.expectationKind === "rate_path") {
    return snapshot.basisPointsText || formatLineList(snapshot.lines);
  }
  const lines = displayConsensusLines(event.id, snapshot.lines);
  return lines.length ? formatLineList(lines) : null;
}

export function actualText(event: EventRecord, release: ReleaseRecord | null): string | null {
  if (!release) return null;
  if (event.expectationKind === "rate_path") return release.valueText;
  const lines = displayConsensusLines(event.id, parseValueLines(release.valueText));
  return lines.length ? formatLineList(lines) : null;
}

export function displayReleaseValue(eventId: string, valueText: string, kind: EventRecord["expectationKind"]): string {
  if (kind === "rate_path") return valueText;
  const lines = displayConsensusLines(eventId, parseValueLines(valueText));
  return lines.length ? formatLineList(lines) : "年率尚未记录";
}

export function displayReleaseLines(eventId: string, valueText: string, kind: EventRecord["expectationKind"]): ConsensusLine[] {
  if (kind === "rate_path") return valueText ? [{ label: "公布值", value: valueText }] : [];
  const lines = displayConsensusLines(eventId, parseValueLines(valueText));
  return lines.length ? lines : [{ label: "公布值", value: "年率尚未记录" }];
}
