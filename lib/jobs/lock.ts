import fs from "node:fs";
import path from "node:path";
import { dataDir } from "../db";

const STALE_MS = 20 * 60 * 1000;

export async function withJobLock<T>(fn: () => Promise<T>): Promise<T> {
  fs.mkdirSync(dataDir(), { recursive: true });
  const file = path.join(dataDir(), "job.lock");
  let fd: number | null = null;
  try {
    fd = fs.openSync(file, "wx");
  } catch {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (stat && Date.now() - stat.mtimeMs > STALE_MS) {
      fs.rmSync(file, { force: true });
      fd = fs.openSync(file, "wx");
    } else {
      throw new Error("已有更新任务在跑。等它结束再手动开一次。");
    }
  }
  fs.writeFileSync(fd, String(process.pid));
  try {
    return await fn();
  } finally {
    fs.closeSync(fd);
    fs.rmSync(file, { force: true });
  }
}
