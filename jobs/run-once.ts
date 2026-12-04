import { runJob, type JobName } from "../lib/jobs/run";

const name = process.argv[2] as JobName | undefined;
if (name !== "macro" && name !== "earnings" && name !== "all") {
  console.error("用法：npm run update -- macro|earnings|all");
  process.exit(1);
}

runJob(name, "manual")
  .then((result) => {
    console.log(result.log);
    if (!result.ok) process.exitCode = 1;
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
