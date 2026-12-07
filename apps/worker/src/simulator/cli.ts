import { getConfig, getSimulatorConfig } from "@atlas/config";
import { createDatabase } from "@atlas/db";
import {
  importSettlementJob,
  JobQueue,
  pollPayoutReturnsJob,
  reconcileAccountJob,
  reconcileProviderJob,
} from "@atlas/infra";
import { runSimulatorDemo } from "./demo.js";
import { seedSimulatorDemo } from "./seed.js";

/** Local demo commands: `seed` prepares the synthetic merchant, `demo` runs every flow. */
const command = process.argv[2];
if (command !== "seed" && command !== "demo") {
  throw new Error("Usage: simulator <seed|demo>");
}

const config = getConfig();
const simulator = getSimulatorConfig();
if (!simulator) {
  throw new Error(
    "Set ACCOUNT_ONBOARDING_PROVIDER_CODE=simulator to use the local partner simulator.",
  );
}

const db = createDatabase(config);
const log = (message: string) => process.stdout.write(`${message}\n`);

try {
  if (command === "seed") {
    const seeded = await seedSimulatorDemo(db);
    log(
      `Seeded provider "simulator" (id ${seeded.paymentProviderId}) and merchant ${seeded.merchantId}.`,
    );
  } else {
    const queue = new JobQueue({
      connectionString: config.DATABASE_URL,
      ...(config.JOB_QUEUE_DATABASE_ROLE !== undefined
        ? { databaseRole: config.JOB_QUEUE_DATABASE_ROLE }
        : {}),
      applicationName: "atlas-simulator-demo",
      role: "producer",
      jobs: [importSettlementJob, pollPayoutReturnsJob, reconcileProviderJob, reconcileAccountJob],
    });
    await queue.start();
    try {
      await runSimulatorDemo({
        apiUrl: `http://127.0.0.1:${config.PORT}`,
        db,
        queue,
        simulator,
        log,
      });
    } finally {
      await queue.stop();
    }
  }
} finally {
  await db.destroy();
}
