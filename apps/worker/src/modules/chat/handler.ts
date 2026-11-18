import type { ProcessChatRunPayload } from "@software/contract";
import type { JobHandler } from "@software/infra";
import type { ChatService } from "./service.js";

export function createChatHandler(service: ChatService): JobHandler<ProcessChatRunPayload> {
  return async (payload, context) => {
    const status = await service.process(payload, context.signal);
    context.logger.info(
      {
        chatRunId: payload.chatRunId,
        merchantId: payload.merchantId,
        mode: payload.mode,
        status,
      },
      "Chat run processed",
    );
  };
}
