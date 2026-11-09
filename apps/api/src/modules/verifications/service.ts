import {
  type BankVerificationResponse,
  BankVerificationResponseSchema,
  bankVerificationsContract,
  type MerchantModeParams,
  MerchantModeParamsSchema,
  type StartBankVerificationBody,
  StartBankVerificationBodySchema,
  UuidSchema,
  type BankVerificationListResponse,
  type PaginationQuery,
  PaginationQuerySchema,
} from "@software/contract";
import {
  appendAuditLog,
  type BankVerificationTarget,
  createBankVerificationRequest,
  type DatabaseClient,
  type DatabaseTransaction,
  findBankAccountById,
  findLatestBankVerification,
  findPaymentProviderByCode,
  findMerchantBankVerificationById,
  listMerchantBankVerifications,
  type MerchantBankVerificationScope,
} from "@software/db";
import type { BankVerificationGateway } from "@software/gateways";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { lockMerchantAccess } from "../merchants/access.js";
import { toBankVerificationDto } from "./mappers.js";

export interface VerificationsServiceOptions {
  db: DatabaseClient;

  resolveProvider(
    trx: DatabaseTransaction,
    scope: MerchantModeParams,
  ): Promise<
    | Pick<
        BankVerificationGateway,
        "paymentProviderCode" | "mode" | "supportedMethods"
      >
    | undefined
  >;

  enqueueDispatch(
    trx: DatabaseTransaction,
    target: BankVerificationTarget,
  ): Promise<void>;
}

function requireActor(context: AuthContext | null) {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  const { principal, merchant } = context;
  const policy = bankVerificationsContract.start.config.access;

  if (
    principal.kind !== "session" ||
    !merchant ||
    !policy.roles.some((role) => role === merchant.role)
  ) {
    throw new AppError(
      "forbidden",
      "An owner or admin session is required to manage bank verifications.",
    );
  }

  const parsed = MerchantModeParamsSchema.safeParse({
    merchantId: merchant.merchantId,
    mode: merchant.mode,
  });

  if (!parsed.success) {
    throw new AppError(
      "forbidden",
      "Merchant and mode access is required.",
    );
  }

  return {
    userId: principal.user.id,
    merchantId: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
  };
}

function parseIdentifier(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", message);
  }

  return parsed.data.toLowerCase();
}

function readScope(
  context: AuthContext | null,
  bankAccountId: string,
): MerchantBankVerificationScope {
  const actor = requireActor(context);

  return {
    merchant_id: actor.merchantId,
    mode: actor.mode,
    bank_account_id: parseIdentifier(
      bankAccountId,
      "Invalid bank account identifier.",
    ),
  };
}

export function createVerificationsService({
  db,
  resolveProvider,
  enqueueDispatch,
}: VerificationsServiceOptions) {
  async function start(
    context: AuthContext | null,
    bankAccountId: string,
    body: StartBankVerificationBody,
    key: string,
  ): Promise<BankVerificationResponse> {
    const actor = requireActor(context);
    const accountId = UuidSchema.safeParse(bankAccountId);
    const parsed = StartBankVerificationBodySchema.safeParse(body);

    if (!accountId.success || !parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid bank verification request.",
      );
    }

    const route = bankVerificationsContract.start;
    const target = {
      merchant_id: actor.merchantId,
      bank_account_id: accountId.data.toLowerCase(),
    };

    return executeIdempotently<BankVerificationResponse>({
      db,
      scope: { user_id: actor.userId },
      key,
      method: route.method,
      path: route.url
        .replace(":merchantId", actor.merchantId)
        .replace(":mode", actor.mode)
        .replace(":bankAccountId", target.bank_account_id),
      body: parsed.data,
      responseCode: 201,
      responseSchema: BankVerificationResponseSchema,

      authorize: async (trx) => {
        await lockMerchantAccess(
          trx,
          actor.userId,
          actor.merchantId,
          route.config.access.roles,
        );
      },

      execute: async (trx) => {
        const account = await findBankAccountById(trx, target);

        if (!account) {
          throw new AppError("not_found", "Bank account not found.");
        }

        if (account.disabled_at !== null) {
          throw new AppError(
            "conflict",
            "A disabled bank account cannot be verified.",
          );
        }

        const routing = await resolveProvider(trx, {
          merchantId: actor.merchantId,
          mode: actor.mode,
        });

        if (!routing || routing.mode !== actor.mode) {
          throw new AppError(
            "service_unavailable",
            "Bank verification is unavailable for this mode.",
          );
        }

        if (!routing.supportedMethods.includes(parsed.data.method)) {
          throw new AppError(
            "validation_error",
            "The selected bank verification method is unavailable.",
          );
        }

        const provider = await findPaymentProviderByCode(
          trx,
          routing.paymentProviderCode,
        );

        if (!provider || !provider.active) {
          throw new AppError(
            "service_unavailable",
            "The bank verification provider is unavailable.",
          );
        }

        const scope = {
          ...target,
          payment_provider_id: provider.id,
          mode: actor.mode,
        };

        const latest = await findLatestBankVerification(trx, scope);

        if (latest?.status === "pending") {
          throw new AppError(
            "conflict",
            "A bank verification is already pending for this provider and mode.",
          );
        }

        const verification = await createBankVerificationRequest(trx, {
          ...scope,
          method: parsed.data.method,
        });

        if (!verification) {
          throw new AppError(
            "conflict",
            "The bank account or provider configuration is not eligible for verification.",
          );
        }

        await enqueueDispatch(trx, {
          ...scope,
          verification_id: verification.id,
        });

        await appendAuditLog(trx, {
          merchant_id: actor.merchantId,
          actor: { kind: "user", id: actor.userId },
          action: "bank_verification.created",
          target: { kind: "bank_verification", id: verification.id },
          metadata: { mode: actor.mode },
        });

        return {
          verification: toBankVerificationDto(verification, provider.code),
        };
      },
    });
  }

  async function list(
    context: AuthContext | null,
    bankAccountId: string,
    query: PaginationQuery,
  ): Promise<BankVerificationListResponse> {
    const scope = readScope(context, bankAccountId);
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid pagination parameters.",
      );
    }

    if (!(await findBankAccountById(db, scope))) {
      throw new AppError("not_found", "Bank account not found.");
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : parseIdentifier(
            parsed.data.cursor,
            "Invalid bank verification cursor.",
          );

    if (
      cursor !== undefined &&
      !(await findMerchantBankVerificationById(db, {
        ...scope,
        verification_id: cursor,
      }))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid bank verification cursor.",
      );
    }

    const page = await listMerchantBankVerifications(db, {
      ...scope,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined
        ? {}
        : { after_verification_id: cursor }),
    });

    return {
      items: page.items.map((verification) =>
        toBankVerificationDto(
          verification,
          verification.payment_provider_code,
        ),
      ),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    bankAccountId: string,
    verificationId: string,
  ): Promise<BankVerificationResponse> {
    const scope = readScope(context, bankAccountId);

    const verification = await findMerchantBankVerificationById(db, {
      ...scope,
      verification_id: parseIdentifier(
        verificationId,
        "Invalid bank verification identifier.",
      ),
    });

    if (!verification) {
      throw new AppError("not_found", "Bank verification not found.");
    }

    return {
      verification: toBankVerificationDto(
        verification,
        verification.payment_provider_code,
      ),
    };
  }

  return { start, list, get };
}

export type VerificationsService = ReturnType<
  typeof createVerificationsService
>;