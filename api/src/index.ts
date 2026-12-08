import { app } from "./app";
import { startEmailWorker } from "./email/queue";
import { env } from "./env";
import { boss } from "./jobs/boss";

await boss.start();
await startEmailWorker();

// Lets a running job finish before the process exits on a deploy or Ctrl-C.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await boss.stop();
    process.exit(0);
  });
}

export default { port: env.PORT, fetch: app.fetch };
