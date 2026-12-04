import Link from "next/link";
import {
  getEvent,
  latestComment,
  latestSnapshot,
  listAssessments,
  listExpectationChanges,
  listMaxPain,
  listObservations,
  listReleases,
  listScheduleRevisions,
  listWatchlist,
} from "@/lib/db";
import { directionForEvent, displayConsensusLines, displayJoinedText, displayReleaseLines, displayReleaseValue, mergeStats, parseValueLines, usesYearOverYearOnly } from "@/lib/display";
import { importanceLabel } from "@/lib/importance";
import { isAfterHoursEarnings } from "@/lib/market";
import { reactionSlots } from "@/lib/reactions";
import { eventClockLine, formatCollectedAt, summaryWithoutClock } from "@/lib/time";
import { SiteHeader } from "./site-header";
import { StanceLabel, stanceCardClass } from "./stance-label";

const KIND_LABEL = {
  data_consensus: "数据共识",
  rate_path: "利率路径隐含概率",
  none: "这条不记预期",
} as const;

export function EventArticle({ id }: { id: string }) {
  const event = getEvent(id);
  if (!event) return null;
  const changes = listExpectationChanges(id);
  const releases = listReleases(id);
  const maxPain = listMaxPain(id);
  const revisions = listScheduleRevisions(id);
  const assessments = listAssessments(id);
  const observations = listObservations(id);
  const watch = event.symbol ? listWatchlist().find((item) => item.symbol === event.symbol) : undefined;
  const slots = reactionSlots(event, observations, watch ? watch.trackPrice : true);
  const back = event.beijingDate ? `/?m=${event.beijingDate.slice(0, 7)}&d=${event.beijingDate}` : "/";
  const snapshot = event.expectationKind === "none" ? null : latestSnapshot(event.id, event.expectationKind);
  const latestRelease = releases.at(-1);
  const olderReleases = releases.slice(0, -1).toReversed();
  const historyLabels: string[] = [];
  for (const row of olderReleases) {
    for (const line of displayReleaseLines(event.id, row.valueText, event.expectationKind)) {
      if (!historyLabels.includes(line.label)) historyLabels.push(line.label);
    }
  }
  const comment = latestComment(event.id);
  const noteLines = event.notes.split("\n");
  const noteSources = noteLines
    .filter((line) => line.startsWith("来源｜"))
    .map((line) => {
      const [, name, url] = line.split("｜");
      return { name: name ?? "", url: url ?? "" };
    })
    .filter((item) => item.name && item.url);
  const noteText = noteLines.filter((line) => !line.startsWith("来源｜")).join("\n").trim();
  const direction = directionForEvent(event, observations, comment, snapshot, latestRelease ?? null);
  const visibleChanges = changes.filter((change) => {
    const before = displayJoinedText(event.id, change.beforeText) || (change.beforeText === "尚未记录" ? "尚未记录" : "");
    const after = displayJoinedText(event.id, change.afterText);
    if (usesYearOverYearOnly(event.id) && (!after || before === after)) return false;
    return true;
  });
  const statRows = mergeStats(
    displayConsensusLines(event.id, snapshot?.lines ?? []),
    displayConsensusLines(event.id, latestRelease ? parseValueLines(latestRelease.valueText) : []),
  );

  return (
    <>
      <SiteHeader current="home" />
      <main className="wrap stack">
        <article className="sheet pad stack">
          <div>
            <Link href={back} className="back-btn">
              <span aria-hidden="true">←</span> 返回月历
            </Link>
          </div>
          <div className="kicker">
            <span className="pill"><i className={`dot dot-${event.importance}`} />{importanceLabel(event.importance)}</span>
            <span>{KIND_LABEL[event.expectationKind]}</span>
            <Link href="/guide" className="inline-link">颜色含义见说明</Link>
          </div>
          <h2 className="event-title">{event.title}</h2>
          <p className="event-clock">{eventClockLine(event)}</p>
          {event.id.startsWith("hack-") ? <h3>经过简介</h3> : null}
          {summaryWithoutClock(event.summary) ? <p className="event-lead">{summaryWithoutClock(event.summary)}</p> : null}
          {noteText ? <p className="muted">{noteText}</p> : null}
          {noteSources.length > 0 ? (
            <ul className="source-list">
              {noteSources.map((item) => (
                <li key={item.url}>
                  <a href={item.url}>{item.name}</a>
                </li>
              ))}
            </ul>
          ) : null}
          <dl className="kv source-kv">
            <dt>来源</dt><dd>{event.sourceName || "尚未记录"}</dd>
            <dt>链接</dt><dd>{event.sourceUrl ? <a href={event.sourceUrl}>{event.sourceUrl}</a> : "尚未记录"}</dd>
          </dl>
        </article>

        <section className="sheet pad section">
          <h3>预期</h3>
          {event.expectationKind === "none" ? <p className="muted">这条不使用数据共识，也不使用利率路径概率。</p> : null}
          {event.expectationKind === "data_consensus" ? (
            <>
              {statRows.length === 0 ? (
                <p className="stat-empty">{event.id.startsWith("cpi-ref-") || event.id.startsWith("pce-ref-") ? "年率尚未记录。" : "预期尚未记录，公布值尚未记录。"}</p>
              ) : (
                <div className="stat-grid">
                  {statRows.map((row) => (
                    <div key={row.label} className="stat-card">
                      <span className="stat-label">{row.label}</span>
                      <div className="stat-pair">
                        <div>
                          <span className="stat-cap">预期</span>
                          <span className="stat-value">{row.forecast ?? "尚未记录"}</span>
                        </div>
                        <div>
                          <span className="stat-cap">公布</span>
                          <span className={`stat-value${row.actual ? " is-actual" : " is-pending"}`}>{row.actual ?? "未公布"}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <dl className="kv meta-kv">
                <dt>预期来源</dt><dd>{snapshot ? (snapshot.sourceUrl ? <a href={snapshot.sourceUrl}>{snapshot.sourceName}</a> : snapshot.sourceName) : "尚未记录"}</dd>
                <dt>记录时间</dt><dd>{snapshot?.recordedAt ?? "尚未记录"}</dd>
                <dt>公布来源</dt><dd>{latestRelease ? (latestRelease.sourceUrl ? <a href={latestRelease.sourceUrl}>{latestRelease.summary}</a> : latestRelease.summary) : "尚未记录"}</dd>
              </dl>
            </>
          ) : null}
          {event.expectationKind === "rate_path" ? (
            <>
              {snapshot && snapshot.lines.length > 0 ? (
                <>
                  {snapshot.basisPointsText ? <p className="stat-headline">{snapshot.basisPointsText}</p> : null}
                  <div className="stat-grid">
                    {snapshot.lines.map((line) => (
                      <div key={line.label} className="stat-card">
                        <span className="stat-label">{line.label}</span>
                        <span className="stat-value">{line.value}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="stat-empty">维持、加息、降息的隐含概率尚未记录。</p>
              )}
              <dl className="kv meta-kv">
                <dt>类型</dt><dd>利率路径隐含概率，不是 CPI 那种共识数字。</dd>
                <dt>来源</dt><dd>{snapshot ? (snapshot.sourceUrl ? <a href={snapshot.sourceUrl}>{snapshot.sourceName}</a> : snapshot.sourceName) : "尚未记录"}</dd>
                <dt>记录时间</dt><dd>{snapshot?.recordedAt ?? "尚未记录"}</dd>
              </dl>
            </>
          ) : null}
          <h3 style={{ marginTop: 18 }}>预期变化</h3>
          {visibleChanges.length === 0 ? (
            <p className="muted">尚无预期变化。以后只追加，不覆盖。每条会留下摘要、变化前、变化后，有一手来源时附上链接。</p>
          ) : (
            <div className="log-list">
              {visibleChanges.map((change) => {
                const before = displayJoinedText(event.id, change.beforeText) || (change.beforeText === "尚未记录" ? "尚未记录" : "");
                const after = displayJoinedText(event.id, change.afterText);
                const summary = displayJoinedText(event.id, change.summary) || after;
                if (usesYearOverYearOnly(event.id) && (!after || before === after)) return null;
                return (
                <div key={change.id} className="log-card">
                  <strong>{summary}</strong>
                  <p>变化前：{before}</p>
                  <p>变化后：{after}</p>
                  <p className="muted">{change.recordedAt}{change.sourceUrl ? ` · ${change.sourceUrl}` : " · 来源链接尚未记录"}</p>
                </div>
                );
              })}
            </div>
          )}
          {releases.length > 0 ? (
            <>
              <h3 style={{ marginTop: 18 }}>公布记录</h3>
              {latestRelease ? (
                <div className="release-current">
                  <div className="release-current-values">
                    {displayReleaseLines(event.id, latestRelease.valueText, event.expectationKind).map((line) => (
                      <div key={line.label} className="release-current-item">
                        <span className="stat-cap">{line.label}</span>
                        <strong>{line.value}</strong>
                      </div>
                    ))}
                  </div>
                  <p className="muted">采集时间 {formatCollectedAt(latestRelease.recordedAt)}</p>
                </div>
              ) : null}
              {olderReleases.length > 0 ? (
                <div className="release-history">
                  <span className="stat-cap">历史值</span>
                  <div className="release-history-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>采集时间</th>
                          {historyLabels.map((label) => (
                            <th key={label}>{label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {olderReleases.map((row) => {
                          const lines = displayReleaseLines(event.id, row.valueText, event.expectationKind);
                          return (
                            <tr key={row.id}>
                              <td>{formatCollectedAt(row.recordedAt)}</td>
                              {historyLabels.map((label) => (
                                <td key={label}>{lines.find((line) => line.label === label)?.value ?? "—"}</td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
              <div className="release-comment">
                <span className="stat-cap">评论</span>
                {comment ? (
                  <>
                    <p className="release-comment-text">{comment.text}</p>
                    <p className="muted">来源：{comment.sourceUrl ? <a href={comment.sourceUrl}>{comment.sourceName}</a> : comment.sourceName} · {comment.recordedAt}</p>
                  </>
                ) : (
                  <p className="release-comment-text is-pending">评论尚未记录</p>
                )}
              </div>
            </>
          ) : null}
        </section>

        {direction.showStance && (direction.btc || direction.us) ? (
          <section className="sheet pad section">
            <h3>对比特币和美股</h3>
            <div className="stat-grid">
              {direction.btc ? (
                <div className={`stat-card${stanceCardClass(direction.btc.kind)}`}>
                  <span className="stat-label">比特币</span>
                  <StanceLabel kind={direction.btc.kind} label={direction.btc.label} className={`stat-value stance-${direction.btc.kind}${direction.btc.kind === "pending" || direction.btc.kind === "closed" ? " is-pending" : ""}`} />
                  {direction.btc.detail ? <span className="muted">{direction.btc.detail}</span> : null}
                </div>
              ) : null}
              {direction.us ? (
                <div className={`stat-card${stanceCardClass(direction.us.kind)}`}>
                  <span className="stat-label">美股</span>
                  <StanceLabel kind={direction.us.kind} label={direction.us.label} className={`stat-value stance-${direction.us.kind}${direction.us.kind === "pending" || direction.us.kind === "closed" ? " is-pending" : ""}`} />
                  {direction.us.detail ? <span className="muted">{direction.us.detail}</span> : null}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        <section className="sheet pad section">
          <h3>价格观察</h3>
          <p className="muted">{event.marketScope === "crypto"
            ? "比特币全天交易。有确切钟点的看事件后 1 小时；没有确切钟点、影响持续的，看 UTC 当天（币安 BTCUSDT 日 K 线开盘到收盘）。"
            : isAfterHoursEarnings(event)
              ? "盘后公布的财报看次日现金盘开盘到收盘。若次日休市，顺延到随后一个交易日，并写明。数字还没出来时写尚未记录。"
              : "纳指和个股看两个窗口：事件后 1 小时，以及当日美股收盘。比特币全天交易，只看事件后 1 小时。没有 +24 小时。休市写「休市」，不写 0。"}</p>
          <div className="obs-grid">
            {slots.map((slot) => (
              <div key={`${slot.instrument}-${slot.windowKey}`} className="event-link obs-card">
                <span className="kicker">
                  <span>{slot.instrumentLabel}</span>
                  <span>{slot.windowLabel}</span>
                </span>
                <strong className={`obs-value${/^[+-]\d/.test(slot.valueText) ? "" : " is-pending"}`}>{slot.valueText}</strong>
                <span className="muted">{slot.rangeText}</span>
                <span className="muted">{slot.note}</span>
              </div>
            ))}
          </div>
        </section>

        {event.hasMaxPain ? (
          <section className="sheet pad section">
            <h3>最大痛点</h3>
            {maxPain.length === 0 ? <p>尚未记录</p> : maxPain.map((row) => (
              <p key={row.id}>{row.valueText} · {row.summary}{row.recordedAt ? ` · 采集时间 ${formatCollectedAt(row.recordedAt)}` : ""}{row.sourceUrl ? ` · ${row.sourceUrl}` : ""}</p>
            ))}
            <p className="muted">只记比特币季度到期。有可核对的免费来源才追加，采不到就留空。</p>
          </section>
        ) : null}

        {assessments.length > 0 ? (
          <section className="sheet pad section">
            <h3>重要性改级记录</h3>
            <p className="muted">改级会追加在这里，不抹掉原来的级别。红橙黄各代表什么，见<Link href="/guide" className="inline-link">说明</Link>。</p>
            <div className="log-list">
              {assessments.map((row) => (
                <div key={row.id} className="log-card">
                  <p>{row.summary}</p>
                  <p className="muted">{row.beforeImportance} → {row.afterImportance} · {row.recordedAt}</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="sheet pad section">
          <h3>日程订正</h3>
          {revisions.length === 0 ? <p className="muted">发布日还没有改过。</p> : revisions.map((row) => (
            <div key={row.id} className="log-card">
              <p>{row.summary}</p>
              <p>原先：{row.beforeText}</p>
              <p>改为：{row.afterText}</p>
              <p className="muted">{row.sourceUrl ?? "来源链接尚未记录"}</p>
            </div>
          ))}
        </section>

        <div>
          <Link href={back} className="back-btn">
            <span aria-hidden="true">←</span> 返回月历
          </Link>
        </div>
      </main>
    </>
  );
}
