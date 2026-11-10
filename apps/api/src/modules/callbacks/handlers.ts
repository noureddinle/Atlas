import type {
  AcknowledgedResponse,
  PaymentCallbackParams,
} from "@software/contract";
import { AppError } from "@software/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { PaymentCallbacksService } from "./service.js";

export function createPaymentCallbacksHandlers(
  service: PaymentCallbacksService,
) {
  async function receive(
    request: FastifyRequest<{
      Params: PaymentCallbackParams;
      Body: Buffer;
    }>,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    const receipt = await service.receive(
      request.params.paymentId,
      request.body,
      request.headers,
    );

    switch (receipt.outcome) {
      case "invalid_signature":
        throw new AppError(
          "unauthorized",
          "Invalid payment provider signature.",
        );

      case "invalid_payload":
        throw new AppError(
          "validation_error",
          "Invalid payment provider callback.",
        );

      case "verified":
      case "unsupported_event":
        reply.code(202);
        return { accepted: true };

      default:
        throw new Error("Unexpected payment callback outcome");
    }
  }

  return { receive };
}

export type PaymentCallbacksHandlers = ReturnType<
  typeof createPaymentCallbacksHandlers
>;