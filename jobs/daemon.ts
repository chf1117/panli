import { startScheduler } from "../lib/jobs/scheduler";

startScheduler();
console.log("盘历定时任务进程已启动。时区固定为 Asia/Shanghai。");
