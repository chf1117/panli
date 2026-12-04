/**
 * 容器里让定时任务和网站跑在同一个进程里：只有这一个进程打开 SQLite，
 * 不会再出现「另一个进程写库、网站进程读到坏页」的问题。
 * 只有设置了 PANLI_SCHEDULER=1 才启动（docker-compose.yml 里设置了）。
 * 本机开发时不设置，仍然用 `npm run jobs` 单独起定时进程。
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.PANLI_SCHEDULER !== "1") return;
  const { startScheduler } = await import("./lib/jobs/scheduler");
  startScheduler();
  console.log("[panli] 定时任务已在网站进程内启动，时区 Asia/Shanghai。");
}
