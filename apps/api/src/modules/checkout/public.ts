import type { PublicCheckoutSessionResponse } from "@software/contract";
import {
  type DatabaseClient,
  findCheckoutSessionByTokenHash,
  findPublicCheckoutSessionByTokenHash,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext, CheckoutPrincipal } from "../../middleware/index.js";
import { toPublicCheckoutSessionDto } from "./mappers.js";
import { hashCheckoutToken } from "./tokens.js";

export function requireCheckoutPrincipal(
  context: AuthContext | null,
  session: { id: string; mode: "test" | "live" },
): CheckoutPrincipal {
  const principal = context?.principal;
  if (
    principal?.kind !== "checkout_token" ||
    principal.checkoutSessionId !== session.id ||
    principal.mode !== session.mode
  ) {
    throw new AppError("unauthorized", "Checkout authentication failed.");
  }
  return principal;
}

export function createCheckoutPublicService({ db }: { db: DatabaseClient }) {
  async function authenticate(token: string): Promise<CheckoutPrincipal> {
    const session = await findCheckoutSessionByTokenHash(db, hashCheckoutToken(token));
    if (!session) throw new AppError("unauthorized", "Checkout authentication failed.");
    return { kind: "checkout_token", checkoutSessionId: session.id, mode: session.mode };
  }

  async function publicGet(
    context: AuthContext | null,
    token: string,
    signal?: AbortSignal,
  ): Promise<PublicCheckoutSessionResponse> {
    signal?.throwIfAborted();

    if (context?.principal.kind !== "checkout_token") {
      throw new AppError("unauthorized", "Checkout authentication failed.");
    }

    const session = await findPublicCheckoutSessionByTokenHash(db, hashCheckoutToken(token));

    signal?.throwIfAborted();

    if (!session) {
      throw new AppError("unauthorized", "Checkout authentication failed.");
    }

    requireCheckoutPrincipal(context, session);

    return {
      checkoutSession: toPublicCheckoutSessionDto(session),
    };
  }
  return { authenticate, publicGet };
}

export type CheckoutPublicService = ReturnType<typeof createCheckoutPublicService>;
