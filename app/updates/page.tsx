import { UpdatePanel } from "@/components/update-panel";
import { SiteHeader } from "@/components/site-header";
import { listBlackSwanCandidates, listJobRuns } from "@/lib/db";
import { SCHEDULES } from "@/lib/jobs/scheduler";

export default function UpdatesPage() {
  const runs = listJobRuns();
  const candidates = listBlackSwanCandidates().filter((item) => item.status !== "listed");
  return (
    <>
      <SiteHeader current="updates" />
      <main className="wrap stack">
        <section className="sheet pad">
          <h2 style={{ marginTop: 0, fontFamily: "var(--serif)", fontSize: 32 }}>更新</h2>
          <p className="muted">定时任务在容器里用北京时间跑，不调用大模型。手动更新走同一套脚本。</p>
          <ul>
            {SCHEDULES.map((item) => <li key={item.job}>{item.label}</li>)}
          </ul>
          <UpdatePanel requiresToken={Boolean(process.env.UPDATE_TOKEN)} />
        </section>
        <section className="sheet pad">
          <h2 style={{ marginTop: 0, fontFamily: "var(--serif)", fontSize: 26 }}>没有上日历的突发事件线索</h2>
          <p className="muted">脚本从汇总站发现、但没有同时满足「官方或已知媒体确认」和「比特币波动达到 3%」的事件，只留在这里，不会出现在月历上。</p>
          {candidates.length === 0 ? <p className="empty">目前没有。</p> : (
            <ul>
              {candidates.map((item) => (
                <li key={item.id}>
                  <strong>{item.title}（{item.utcDate}）</strong>
                  ：{item.status === "pending" ? "待核对" : "不足 3%，不列入"}。{item.detail}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="sheet pad">
          <h2 style={{ marginTop: 0, fontFamily: "var(--serif)", fontSize: 26 }}>最近的记录</h2>
          {runs.length === 0 ? <p className="empty">还没有跑过更新。点上面的按钮可以现在跑一次。</p> : (
            <div className="log-list">
              {runs.map((run) => (
                <article key={run.id} className="log-card">
                  <strong>{run.jobName === "macro" ? "宏观与收盘" : run.jobName === "earnings" ? "盘后财报" : "全部"} · {run.trigger === "schedule" ? "定时" : "手动"} · {run.status === "ok" ? "完成" : run.status === "running" ? "进行中" : "失败"}</strong>
                  <p className="muted">{run.startedAt}{run.finishedAt ? ` → ${run.finishedAt}` : ""}</p>
                  {run.log ? <p>{run.log}</p> : null}
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </>
  );
}
