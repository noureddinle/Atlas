import type { PgBoss, UpdateQueueOptions } from "pg-boss";
import { InfraError } from "../shared/errors.js";
import { toQueueSettings } from "./options.js";
import type { AnyJob } from "./types.js";

export async function provisionQueue(boss: PgBoss, job: AnyJob): Promise<void> {
  const settings = job.queue;
  if (job.deadLetterName) {
    // Dead jobs are kept longer than live ones: they are evidence for an incident review.
    await boss.createQueue(job.deadLetterName, {
      policy: "standard",
      retryLimit: 0,
      deleteAfterSeconds: 30 * 24 * 3_600,
      retentionSeconds: 30 * 24 * 3_600,
      notify: false,
    });
  }
  await boss.createQueue(job.name, {
    policy: settings.policy,
    ...toQueueSettings(job),
  });

  // createQueue never changes an existing queue: push current settings, and
  // refuse to run if the policy, which pg-boss cannot change, has drifted.
  const update: UpdateQueueOptions = {
    ...toQueueSettings(job),
    deadLetter: job.deadLetterName,
    ...(settings.retryBackoff ? {} : { retryDelayMax: null }),
  };
  await boss.updateQueue(job.name, update);
  const existing = await boss.getQueue(job.name);
  if (existing && existing.policy !== settings.policy) {
    throw new InfraError(
      "invalid_state",
      `Queue "${job.name}" exists with policy "${existing.policy}" but is defined as "${settings.policy}". ` +
        "pg-boss cannot change a policy: drain and delete the queue, or define a new job name.",
    );
  }
}
