import { MERCHANT_WEBHOOK_SIGNATURE_HEADER } from "@software/contract";
import {
  type FieldEncryptor,
  signWebhook,
  webhookSecretEncryptionOptions,
} from "@software/crypto";
import type { ClaimedWebhookDelivery } from "@software/db";
import { InfraError, type PublicHttpsSender } from "@software/infra";
import { serializeWebhookEvent } from "./mappers.js";

export async function sendWebhookDelivery(
  delivery: ClaimedWebhookDelivery,
  encryption: Pick<FieldEncryptor, "decrypt">,
  sender: PublicHttpsSender,
  signal?: AbortSignal,
) {
  let failureCode = "invalid_event";

  try {
    signal?.throwIfAborted();

    const body = serializeWebhookEvent(delivery.event);

    failureCode = "secret_unavailable";

    const secret = await encryption.decrypt(
      delivery.secret_encrypted.toString("utf8"),
      webhookSecretEncryptionOptions({
        merchantId: delivery.event.merchant_id,
        mode: delivery.event.mode,
        endpointId: delivery.endpoint_id,
      }),
    );

    let signature: string;

    try {
      signal?.throwIfAborted();

      signature = signWebhook({
        payload: body,
        secrets: secret.toString("utf8"),
      }).header;
    } finally {
      secret.fill(0);
    }

    failureCode = "https_unavailable";

    const response = await sender.postJson({
      url: delivery.url,
      body,
      headers: {
        [MERCHANT_WEBHOOK_SIGNATURE_HEADER]: signature,
      },
      ...(signal === undefined ? {} : { signal }),
    });

    return { response, errorCode: null };
  } catch (error) {
    signal?.throwIfAborted();

    if (error instanceof InfraError) {
      if (error.code === "timeout") {
        failureCode = "timeout";
      } else if (error.code === "invalid_argument") {
        failureCode = "request_rejected";
      }
    }

    return {
      response: undefined,
      errorCode: failureCode,
    };
  }
}