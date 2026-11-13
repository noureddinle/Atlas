import type { ProcessAssistantJobPayload } from "@software/contract";
import type { JobHandler } from "@software/infra";
import type { AssistantService } from "./service.js";

export function createAssistantHandler(
  service: AssistantService,
): JobHandler<ProcessAssistantJobPayload> {
  return async (payload, context) => {
    const status = await service.process(payload, context.signal);
    context.logger.info(
      {
        assistantJobId: payload.assistantJobId,
        merchantId: payload.merchantId,
        mode: payload.mode,
        status,
      },
      "Assistant job processed",
    );
  };
}
