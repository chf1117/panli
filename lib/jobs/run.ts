import { finishJobRun, startJobRun } from "../db";
import { collectEarningsDates } from "./earnings";
import { withJobLock } from "./lock";
import { collectBlackSwans } from "./blackswan";
import { collectClosesAndReactions } from "./prices";
import { collectExpectations } from "./expectations";
import { refreshOfficialSchedules } from "./schedules";

export type JobName = "macro" | "earnings" | "all";

export async function runJob(name: JobName, trigger: "schedule" | "manual"): Promise<{ ok: boolean; log: string; error?: string }> {
  return withJobLock(async () => {
    const id = startJobRun(name, trigger);
    const log: string[] = [];
    try {
      if (name === "macro" || name === "all") {
        log.push("宏观与收盘：核对官方发布日，尝试写入预期，并尝试写入已经能解析的价格。");
        await refreshOfficialSchedules(log);
        await collectExpectations(log);
        await collectClosesAndReactions(log);
        await collectBlackSwans(log);
      }
      if (name === "earnings" || name === "all") {
        log.push("财报：只补日期。共识和未经解析的涨跌保持空白。");
        await collectEarningsDates(log);
        await collectClosesAndReactions(log);
      }
      const text = log.join("\n");
      finishJobRun(id, "ok", text);
      return { ok: true, log: text };
    } catch (error) {
      const message = error instanceof Error ? error.message : "更新失败";
      log.push(message);
      const text = log.join("\n");
      finishJobRun(id, "error", text);
      return { ok: false, log: text, error: message };
    }
  });
}
