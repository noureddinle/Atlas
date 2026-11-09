import { CheckoutTokenSchema, HttpsUrlSchema } from "@software/contract";
import { createSecretToken, hashSecretToken, type SecretToken } from "@software/crypto";
import { AppError } from "@software/shared";

function parseCheckoutToken(value: unknown): string {
  const parsed = CheckoutTokenSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("unauthorized", "Checkout authentication failed.");
  }

  return parsed.data;
}

export function createCheckoutToken(): SecretToken {
  return createSecretToken("checkout");
}

export function hashCheckoutToken(value: unknown): string {
  return hashSecretToken(parseCheckoutToken(value));
}

export function createCheckoutUrlBuilder(publicCheckoutBaseUrl: string): (token: string) => string {
  const parsed = HttpsUrlSchema.safeParse(publicCheckoutBaseUrl);

  if (!parsed.success) {
    throw new Error("Invalid public checkout base URL");
  }

  const baseUrl = new URL(parsed.data);

  if (baseUrl.search || baseUrl.hash) {
    throw new Error("Public checkout base URL must not contain a query or fragment");
  }

  baseUrl.pathname = `${baseUrl.pathname.replace(/\/+$/, "")}/`;

  return (token) => {
    const value = parseCheckoutToken(token);

    return new URL(encodeURIComponent(value), baseUrl).href;
  };
}
