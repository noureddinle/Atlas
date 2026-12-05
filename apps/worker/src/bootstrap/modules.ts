import { getVerificationConfig } from "@atlas/config";
import {
  createChatClient,
  createChatGrants,
  createChatRunEncryption,
  createPublicHttpsSender,
  deleteStorageObjectJob,
  deliverWebhooksJob,
  emailJob,
  expireCheckoutSessionsJob,
  importSettlementJob,
  type JobDefinition,
  type JobHandler,
  type JobQueue,
  pollPayoutReturnsJob,
  processAccountApplicationJob,
  processAccountVerificationJob,
  processBusinessAccountOpeningJob,
  processChatRunJob,
  processPaymentCallbacksJob,
  processPaymentJob,
  processPayoutJob,
  processPotClosureJob,
  processPotOpeningJob,
  processPotTransferJob,
  processRefundJob,
  processSubscriptionsJob,
  processVerificationCaseJob,
  pruneIdempotencyKeysJob,
  publishOutboxJob,
  reconcileAccountJob,
  reconcileProviderJob,
  recoverAccountApplicationsJob,
  recoverBusinessAccountOpeningsJob,
  recoverChatRunsJob,
  recoverPaymentsJob,
  recoverPayoutsJob,
  recoverPotClosuresJob,
  recoverPotOpeningsJob,
  recoverPotTransfersJob,
  recoverRefundsJob,
  recoverVerificationCasesJob,
  relayOutboxJob,
} from "@atlas/infra";
import { createConfiguredVerificationProvider } from "../clients/index.js";
import {
  createAccountApplicationRecoveryHandler,
  createAccountApplicationsHandler,
  createAccountApplicationsProcessor,
  createBusinessAccountOpeningRecoveryHandler,
  createBusinessAccountOpeningsHandler,
  createBusinessAccountOpeningsProcessor,
} from "../modules/business-accounts/index.js";
import {
  createPaymentCallbacksHandler,
  createPaymentCallbacksService,
} from "../modules/callbacks/index.js";
import {
  createChatHandler,
  createChatRecoveryHandler,
  createChatService,
} from "../modules/chat/index.js";
import {
  createCheckoutExpiryHandler,
  createCheckoutExpiryService,
} from "../modules/checkout/index.js";
import type { EmailsHandlerOptions } from "../modules/emails/index.js";
import { createEmailsHandler } from "../modules/emails/index.js";
import { createIdempotencyPruningHandler } from "../modules/idempotency/index.js";
import {
  createOutboxHandler,
  createOutboxRelayHandler,
  createOutboxRelayProcessor,
  createOutboxService,
} from "../modules/outbox/index.js";
import {
  createPaymentRecoveryHandler,
  createPaymentsHandler,
  createPaymentsService,
} from "../modules/payments/index.js";
import {
  createPayoutRecoveryHandler,
  createPayoutReturnRecorder,
  createPayoutReturnsHandler,
  createPayoutsHandler,
  createPayoutsService,
} from "../modules/payouts/index.js";
import {
  createPotClosureRecoveryHandler,
  createPotClosuresHandler,
  createPotClosuresProcessor,
  createPotOpeningRecoveryHandler,
  createPotOpeningsHandler,
  createPotOpeningsProcessor,
  createPotTransferRecoveryHandler,
  createPotTransfersHandler,
  createPotTransfersProcessor,
} from "../modules/pots/index.js";
import {
  createAccountReconciliationHandler,
  createAccountReconciliationService,
  createReconciliationHandler,
  createReconciliationService,
} from "../modules/reconciliation/index.js";
import {
  createRefundRecoveryHandler,
  createRefundsHandler,
  createRefundsService,
} from "../modules/refunds/index.js";
import {
  createSettlementsHandler,
  createSettlementsService,
} from "../modules/settlements/index.js";
import { createStorageDeletionHandler } from "../modules/storage/index.js";
import {
  createSubscriptionInvoiceDetailsPreparer,
  createSubscriptionsHandler,
  createSubscriptionsService,
} from "../modules/subscriptions/index.js";
import {
  createVerificationCasesHandler,
  createVerificationCasesProcessor,
  createVerificationCasesRecoveryHandler,
  createVerificationsHandler,
  createVerificationsService,
} from "../modules/verifications/index.js";
import {
  createWebhookDeliveryHandler,
  createWebhookDeliveryService,
} from "../modules/webhooks/index.js";
import type { WorkerProcessingOptions, WorkerRuntime } from "./types.js";
import { createConfiguredKybPolicy } from "./verifications.js";

interface WorkerModule {
  job: JobDefinition<object>;
  register(queue: JobQueue): Promise<void>;
}

function worker<T extends object>(
  job: JobDefinition<T>,
  handler: (queue: JobQueue) => JobHandler<T>,
): WorkerModule {
  return {
    job,
    async register(queue) {
      await queue.work(job, handler(queue), { concurrency: 1, batchSize: 1 });
    },
  };
}

export function createWorkerModules({
  runtime,
  transport,
  processing,
}: {
  runtime: WorkerRuntime;
  transport: EmailsHandlerOptions["transport"];
  processing: WorkerProcessingOptions;
}) {
  const { db, encryption, eventPublisher, chatProgress, logger, storage } = runtime;
  const verificationConfig = getVerificationConfig();
  const verificationProvider =
    processing.hostedVerifications ?? createConfiguredVerificationProvider(verificationConfig);
  const kybPolicy = processing.kybPolicy ?? createConfiguredKybPolicy(verificationConfig);
  const modules = [
    worker(processVerificationCaseJob, () =>
      createVerificationCasesHandler(
        createVerificationCasesProcessor({
          db,
          encryption,
          ...(verificationProvider ? { provider: verificationProvider } : {}),
          ...(kybPolicy ? { kybPolicy } : {}),
        }),
      ),
    ),
    worker(recoverVerificationCasesJob, (queue) =>
      createVerificationCasesRecoveryHandler(db, queue),
    ),
    worker(processChatRunJob, () =>
      createChatHandler(
        createChatService({
          db,
          client: createChatClient(runtime.config),
          grants: createChatGrants(Buffer.from(runtime.config.CHAT_TOOL_SIGNING_KEY, "hex")),
          encryption: createChatRunEncryption(encryption),
          ...(chatProgress ? { progress: chatProgress } : {}),
          logger,
        }),
      ),
    ),
    worker(recoverChatRunsJob, (queue) => createChatRecoveryHandler({ db, queue })),
    worker(emailJob, () => createEmailsHandler({ encryption, transport })),
    worker(publishOutboxJob, (queue) =>
      createOutboxHandler({
        service: createOutboxService({ db }),
        queue,
        relay: eventPublisher !== undefined,
      }),
    ),
    worker(deliverWebhooksJob, (queue) =>
      createWebhookDeliveryHandler({
        service: createWebhookDeliveryService({
          db,
          encryption,
          sender: createPublicHttpsSender(),
        }),
        queue,
      }),
    ),
    worker(processPaymentCallbacksJob, (queue) =>
      createPaymentCallbacksHandler({
        service: createPaymentCallbacksService({ db }),
        queue,
      }),
    ),
    worker(expireCheckoutSessionsJob, (queue) =>
      createCheckoutExpiryHandler({
        service: createCheckoutExpiryService({ db }),
        queue,
      }),
    ),
    worker(processSubscriptionsJob, (queue) =>
      createSubscriptionsHandler({
        service: createSubscriptionsService({
          db,
          encryption,
          prepareInvoiceDetails: createSubscriptionInvoiceDetailsPreparer({
            encryption,
          }),
        }),
        queue,
      }),
    ),
    worker(pruneIdempotencyKeysJob, () => createIdempotencyPruningHandler({ db })),
  ];
  if (eventPublisher) {
    const relay = createOutboxRelayProcessor({ db, publisher: eventPublisher });

    modules.push(worker(relayOutboxJob, (queue) => createOutboxRelayHandler({ relay, queue })));
  }
  if (storage) {
    modules.push(worker(deleteStorageObjectJob, () => createStorageDeletionHandler({ storage })));
  }
  if (processing.payments) {
    const service = createPaymentsService({ ...processing.payments, db });

    modules.push(
      worker(processPaymentJob, (queue) => createPaymentsHandler({ service, queue })),
      worker(recoverPaymentsJob, (queue) => createPaymentRecoveryHandler({ db, queue })),
    );
  }
  if (processing.payouts) {
    const service = createPayoutsService({ ...processing.payouts, db });

    modules.push(
      worker(processPayoutJob, (queue) => createPayoutsHandler({ service, queue })),
      worker(recoverPayoutsJob, (queue) => createPayoutRecoveryHandler({ db, queue })),
    );
  }
  if (processing.payoutReturns) {
    const recorder = createPayoutReturnRecorder({ db });
    const { fetchPayoutReturns } = processing.payoutReturns;

    modules.push(
      worker(pollPayoutReturnsJob, (queue) =>
        createPayoutReturnsHandler({ fetchPayoutReturns, recorder, queue }),
      ),
    );
  }
  if (processing.refunds) {
    const service = createRefundsService({ ...processing.refunds, db });

    modules.push(
      worker(processRefundJob, (queue) => createRefundsHandler({ service, queue })),
      worker(recoverRefundsJob, (queue) => createRefundRecoveryHandler({ db, queue })),
    );
  }
  if (processing.potOpenings) {
    const processor = createPotOpeningsProcessor({
      ...processing.potOpenings,
      db,
    });

    modules.push(
      worker(processPotOpeningJob, (queue) => createPotOpeningsHandler({ processor, queue })),
      worker(recoverPotOpeningsJob, (queue) => createPotOpeningRecoveryHandler({ db, queue })),
    );
  }
  if (processing.potTransfers) {
    const processor = createPotTransfersProcessor({
      ...processing.potTransfers,
      db,
    });

    modules.push(
      worker(processPotTransferJob, (queue) => createPotTransfersHandler({ processor, queue })),
      worker(recoverPotTransfersJob, (queue) => createPotTransferRecoveryHandler({ db, queue })),
    );
  }
  if (processing.potClosures) {
    const processor = createPotClosuresProcessor({ ...processing.potClosures, db });

    modules.push(
      worker(processPotClosureJob, (queue) => createPotClosuresHandler({ processor, queue })),
      worker(recoverPotClosuresJob, (queue) => createPotClosureRecoveryHandler({ db, queue })),
    );
  }
  if (processing.accountApplications) {
    const options = processing.accountApplications;

    modules.push(
      worker(processAccountApplicationJob, (queue) =>
        createAccountApplicationsHandler({
          processor: createAccountApplicationsProcessor({
            ...options,
            db,
            // The opening commits with the approval that initiates it.
            async enqueueOpening(trx, target) {
              const id = await queue.send(
                processBusinessAccountOpeningJob,
                {
                  version: 1,
                  merchantId: target.merchant_id,
                  businessAccountId: target.business_account_id,
                },
                { transaction: trx },
              );
              if (id === null) throw new Error("Business account opening was not scheduled.");
            },
          }),
          queue,
        }),
      ),
      worker(recoverAccountApplicationsJob, (queue) =>
        createAccountApplicationRecoveryHandler({ db, queue }),
      ),
    );
  }
  if (processing.businessAccountOpenings) {
    const processor = createBusinessAccountOpeningsProcessor({
      ...processing.businessAccountOpenings,
      db,
    });

    modules.push(
      worker(processBusinessAccountOpeningJob, (queue) =>
        createBusinessAccountOpeningsHandler({ processor, queue }),
      ),
      worker(recoverBusinessAccountOpeningsJob, (queue) =>
        createBusinessAccountOpeningRecoveryHandler({ db, queue }),
      ),
    );
  }
  if (processing.accountReconciliation) {
    const service = createAccountReconciliationService({
      ...processing.accountReconciliation,
      db,
    });
    modules.push(
      worker(reconcileAccountJob, () => createAccountReconciliationHandler({ service })),
    );
  }
  if (processing.verifications) {
    const service = createVerificationsService({ ...processing.verifications, db });
    modules.push(
      worker(processAccountVerificationJob, (queue) =>
        createVerificationsHandler({ service, queue }),
      ),
    );
  }
  if (processing.settlements) {
    const service = createSettlementsService({ ...processing.settlements, db });
    modules.push(
      worker(importSettlementJob, (queue) => createSettlementsHandler({ service, queue })),
    );
  }
  if (processing.reconciliation) {
    const service = createReconciliationService({ ...processing.reconciliation, db });
    modules.push(worker(reconcileProviderJob, () => createReconciliationHandler({ service })));
  }
  return {
    jobs: modules.map(({ job }) => job),
    async register(queue: JobQueue, signal: AbortSignal): Promise<void> {
      for (const module of modules) {
        signal.throwIfAborted();
        await module.register(queue);
      }
    },
  };
}
