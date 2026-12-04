import { schedule } from "node-cron";
import { runJob, type JobName } from "./run";

export const SCHEDULES: Array<{ job: Exclude<JobName, "all">; cron: string; label: string }> = [
  { job: "macro", cron: "0 6 * * *", label: "每天北京时间 06:00：核对已公布的宏观数据，尝试写入预期，并记录能解析到的美股收盘与价格观察" },
  { job: "earnings", cron: "0 10 * * *", label: "每天北京时间 10:00：补盘后财报日期，并记录能解析到的个股观察" },
];

const globalState = globalThis as { __panliScheduler?: boolean };

export function startScheduler(): void {
  if (globalState.__panliScheduler) return;
  globalState.__panliScheduler = true;
  for (const item of SCHEDULES) {
    const task = schedule(
      item.cron,
      async () => {
        const result = await runJob(item.job, "schedule");
        console.log(`[panli] ${item.job} ${result.ok ? "完成" : "失败"}`);
      },
      { timezone: "Asia/Shanghai", name: item.job, noOverlap: true },
    );
    console.log(`[panli] 已排程 ${item.label}。下次：${task.getNextRun()?.toISOString() ?? "未知"}`);
  }
}
