import { InfraError, type PublicHostLookup, resolvePublicHttpsDestination } from "@atlas/infra";
import { AppError } from "@atlas/shared";

export type { PublicHostLookup as WebhookHostLookup } from "@atlas/infra";

export async function assertPublicWebhookDestination(
  value: string,
  resolver?: PublicHostLookup,
): Promise<void> {
  try {
    await resolvePublicHttpsDestination(value, resolver);
  } catch (error) {
    if (error instanceof InfraError) {
      if (error.code === "invalid_argument") {
        throw new AppError("validation_error", "Webhook URLs must target the public Internet.");
      }

      if (error.code === "backend_unavailable") {
        throw new AppError(
          "service_unavailable",
          "Webhook destination could not be validated. Retry later.",
        );
      }
    }

    throw error;
  }
}
