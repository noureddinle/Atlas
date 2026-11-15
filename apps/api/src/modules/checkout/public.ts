import {
  type PublicCheckoutSessionResponse,
  type ResourceChangeTarget,
  ResourceChangeTargetSchema,
} from "@software/contract";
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

async function readAuthorizedCheckout(
  db: DatabaseClient,
  context: AuthContext | null,
  token: string,
  signal?: AbortSignal,
) {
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

  return session;
}

export function createCheckoutPublicService({ db }: { db: DatabaseClient }) {
  async function authenticate(token: string): Promise<CheckoutPrincipal> {
    const session = await findCheckoutSessionByTokenHash(db, hashCheckoutToken(token));

    if (!session) {
      throw new AppError("unauthorized", "Checkout authentication failed.");
    }

    return {
      kind: "checkout_token",
      checkoutSessionId: session.id,
      mode: session.mode,
    };
  }

  async function publicGet(
    context: AuthContext | null,
    token: string,
    signal?: AbortSignal,
  ): Promise<PublicCheckoutSessionResponse> {
    const session = await readAuthorizedCheckout(db, context, token, signal);

    return {
      checkoutSession: toPublicCheckoutSessionDto(session),
    };
  }

  return { authenticate, publicGet };
}

export interface CheckoutStreamSnapshot {
  readonly snapshot: PublicCheckoutSessionResponse;
  readonly target: ResourceChangeTarget;
}

export function createCheckoutStreamReadService({ db }: { db: DatabaseClient }) {
  async function getSnapshot(
    context: AuthContext | null,
    token: string,
    signal: AbortSignal,
  ): Promise<CheckoutStreamSnapshot> {
    const session = await readAuthorizedCheckout(db, context, token, signal);

    return {
      snapshot: {
        checkoutSession: toPublicCheckoutSessionDto(session),
      },
      target: ResourceChangeTargetSchema.parse({
        resource: "checkout_session",
        merchantId: session.merchant_id,
        mode: session.mode,
        resourceId: session.id,
      }),
    };
  }

  return { getSnapshot };
}

export type CheckoutPublicService = ReturnType<typeof createCheckoutPublicService>;
export type CheckoutStreamReadService = ReturnType<typeof createCheckoutStreamReadService>;
