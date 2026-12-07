import type {
  RecoverAccountApplicationsPayload,
  RecoverMainAccountOpeningsPayload,
} from "@atlas/contract";
import {
  type DatabaseClient,
  listRecoverableAccountApplications,
  listRecoverableMainAccountOpenings,
} from "@atlas/db";
import {
  type JobHandler,
  type JobQueue,
  processAccountApplicationJob,
  processMainAccountOpeningJob,
  recoverAccountApplicationsJob,
  recoverMainAccountOpeningsJob,
} from "@atlas/infra";

const PAGE_SIZE = 100;
const STALE_AFTER_MS = 5 * 60_000;
const DEDUP_WINDOW_SECONDS = 60;

export interface AccountOnboardingRecoveryHandlerOptions {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
}

/** Re-sends or polls submitted applications whose partner decision is pending. */
export function createAccountApplicationRecoveryHandler({
  db,
  queue,
}: AccountOnboardingRecoveryHandlerOptions): JobHandler<RecoverAccountApplicationsPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();
    const staleBefore =
      payload.cursor?.staleBefore ?? new Date(Date.now() - STALE_AFTER_MS).toISOString();

    const applications = await listRecoverableAccountApplications(db, {
      stale_before: new Date(staleBefore),
      limit: PAGE_SIZE,
      ...(payload.cursor ? { after_application_id: payload.cursor.afterApplicationId } : {}),
    });

    let enqueued = 0;
    for (const application of applications) {
      context.signal.throwIfAborted();
      const id = await queue.send(
        processAccountApplicationJob,
        {
          version: 1,
          merchantId: application.merchant_id,
          applicationId: application.application_id,
        },
        { singletonKey: application.application_id, singletonSeconds: DEDUP_WINDOW_SECONDS },
      );
      if (id !== null) enqueued += 1;
    }

    const last = applications.at(-1);
    if (applications.length === PAGE_SIZE && last !== undefined) {
      await queue.send(
        recoverAccountApplicationsJob,
        { version: 1, cursor: { staleBefore, afterApplicationId: last.application_id } },
        {
          singletonKey: `${staleBefore}:${last.application_id}`,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );
    }

    context.logger.info(
      { staleBefore, candidates: applications.length, enqueued },
      "Account application recovery page queued",
    );
  };
}

export function createMainAccountOpeningRecoveryHandler({
  db,
  queue,
}: AccountOnboardingRecoveryHandlerOptions): JobHandler<RecoverMainAccountOpeningsPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();
    const staleBefore =
      payload.cursor?.staleBefore ?? new Date(Date.now() - STALE_AFTER_MS).toISOString();

    const openings = await listRecoverableMainAccountOpenings(db, {
      stale_before: new Date(staleBefore),
      limit: PAGE_SIZE,
      ...(payload.cursor
        ? { after_main_account_opening_id: payload.cursor.afterMainAccountOpeningId }
        : {}),
    });

    let enqueued = 0;
    for (const opening of openings) {
      context.signal.throwIfAborted();
      const id = await queue.send(
        processMainAccountOpeningJob,
        {
          version: 1,
          merchantId: opening.merchant_id,
          mainAccountOpeningId: opening.main_account_opening_id,
        },
        { singletonKey: opening.main_account_opening_id, singletonSeconds: DEDUP_WINDOW_SECONDS },
      );
      if (id !== null) enqueued += 1;
    }

    const last = openings.at(-1);
    if (openings.length === PAGE_SIZE && last !== undefined) {
      await queue.send(
        recoverMainAccountOpeningsJob,
        {
          version: 1,
          cursor: { staleBefore, afterMainAccountOpeningId: last.main_account_opening_id },
        },
        {
          singletonKey: `${staleBefore}:${last.main_account_opening_id}`,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );
    }

    context.logger.info(
      { staleBefore, candidates: openings.length, enqueued },
      "Main account opening recovery page queued",
    );
  };
}
