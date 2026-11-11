import type { ReconcileProviderPayload } from "@software/contract";
import type { JobHandler } from "@software/infra";
import { PermanentJobError } from "@software/infra";
import { describeReconciliationFailure } from "./errors.js";
import type { ReconciliationService } from "./service.js";

export interface ReconciliationHandlerOptions {
  service: ReconciliationService;
}
export function createReconciliationHandler({
  service,
}: ReconciliationHandlerOptions): JobHandler<ReconcileProviderPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();
    try {
      const result = await service.process(payload, context.signal);
      context.signal.throwIfAborted();
      const fields = {
        paymentProviderId: payload.paymentProviderId,
        mode: payload.mode,
        currency: payload.currency,
        runId: result.runId,
        status: result.status,
        replayed: result.replayed,
      };
      if (result.status === "ok") context.logger.info(fields, "Reconciliation recorded");
      else context.logger.warn(fields, "Reconciliation findings require review");
    } catch (error) {
      context.signal.throwIfAborted();
      const failure = describeReconciliationFailure(error);
      if (failure) {
        context.logger.warn(
          {
            paymentProviderId: payload.paymentProviderId,
            mode: payload.mode,
            currency: payload.currency,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Reconciliation could not be recorded",
        );
        if (failure.permanent)
          throw new PermanentJobError("Reconciliation requires review.", { cause: error });
      }
      throw error;
    }
  };
}
