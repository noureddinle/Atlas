import { createHash, randomBytes } from "node:crypto";
import {
  type ConfirmRecipientBody,
  type RecipientConfirmationChallengeResponse,
  RecipientConfirmationChallengeResponseSchema,
  type RecipientResponse,
  RecipientResponseSchema,
  recipientsContract,
} from "@atlas/contract";
import type { FieldEncryptor } from "@atlas/crypto";
import {
  confirmRecipient,
  type DatabaseClient,
  type DatabaseTransaction,
  findRecipientCredentialsById,
  issueRecipientConfirmationChallenge,
  type RecipientTarget,
} from "@atlas/db";
import { AppError, isValidMoroccanRib } from "@atlas/shared";
import {
  executeIdempotently,
  type IdempotencyResponseEncryption,
} from "../../../idempotency/index.js";
import type { AuthContext } from "../../auth/identity/index.js";
import { authorizeRecipientWrite, requireRecipientActor } from "../access.js";
import { recipientRibEncryptionOptions } from "../encryption.js";
import { throwRecipientError } from "../errors.js";
import { toRecipientDto } from "../mappers.js";
import { parseConfirmRecipient, parseRecipientUuid } from "../validation.js";

const CHALLENGE_TTL_SECONDS = 600;

function tokenHash(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}

export interface RecipientConfirmationOptions {
  db: DatabaseClient;
  encryptor: Pick<FieldEncryptor, "decrypt">;
  /** Challenge tokens are credentials: stored replays are encrypted. */
  responseEncryption: IdempotencyResponseEncryption;
}

export function createRecipientConfirmation({
  db,
  encryptor,
  responseEncryption,
}: RecipientConfirmationOptions) {
  /** Legacy destinations were stored before RIB key validation; check before activation. */
  async function assertStoredRibIsValid(
    trx: DatabaseTransaction,
    target: RecipientTarget,
  ): Promise<void> {
    const credentials = await findRecipientCredentialsById(trx, target);
    if (!credentials) throw new AppError("not_found", "Recipient not found.");

    const rib = await encryptor.decrypt(
      credentials.rib_encrypted.toString("utf8"),
      recipientRibEncryptionOptions(target),
    );

    try {
      if (!isValidMoroccanRib(rib.toString("utf8"))) {
        throw new AppError(
          "conflict",
          "The recipient RIB fails its control key. Disable it and add the recipient again.",
        );
      }
    } finally {
      rib.fill(0);
    }
  }

  async function startConfirmation(
    context: AuthContext | null,
    recipientId: string,
    key: string,
  ): Promise<RecipientConfirmationChallengeResponse> {
    const access = requireRecipientActor(context);
    const target = {
      ...access.scope,
      recipient_id: parseRecipientUuid(recipientId, "Invalid recipient identifier."),
    };
    const route = recipientsContract.startConfirmation;

    try {
      return await executeIdempotently<RecipientConfirmationChallengeResponse>({
        db,
        scope: { user_id: access.userId },
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":recipientId", target.recipient_id),
        body: {},
        responseCode: 201,
        responseSchema: RecipientConfirmationChallengeResponseSchema,
        responseEncryption,
        authorize: (trx) => authorizeRecipientWrite(trx, access, "startConfirmation"),
        execute: async (trx) => {
          const token = randomBytes(32).toString("base64url");
          const challenge = await issueRecipientConfirmationChallenge(trx, {
            ...target,
            actor: access.actor,
            user_id: access.userId,
            token_hash: tokenHash(token),
            ttl_seconds: CHALLENGE_TTL_SECONDS,
          });

          return {
            recipientId: challenge.recipient_id,
            challengeToken: token,
            expiresAt: challenge.expires_at.toISOString(),
          };
        },
      });
    } catch (error) {
      throwRecipientError(error);
    }
  }

  async function confirm(
    context: AuthContext | null,
    recipientId: string,
    body: ConfirmRecipientBody,
    key: string,
  ): Promise<RecipientResponse> {
    const access = requireRecipientActor(context);
    const target = {
      ...access.scope,
      recipient_id: parseRecipientUuid(recipientId, "Invalid recipient identifier."),
    };
    const input = parseConfirmRecipient(body);
    const route = recipientsContract.confirm;

    try {
      return await executeIdempotently<RecipientResponse>({
        db,
        scope: { user_id: access.userId },
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":recipientId", target.recipient_id),
        // Only the token's digest enters the idempotency fingerprint.
        body: { challengeTokenHash: tokenHash(input.challengeToken).toString("hex") },
        responseCode: 200,
        responseSchema: RecipientResponseSchema,
        authorize: (trx) => authorizeRecipientWrite(trx, access, "confirm"),
        execute: async (trx) => {
          await assertStoredRibIsValid(trx, target);

          const result = await confirmRecipient(trx, {
            ...target,
            actor: access.actor,
            user_id: access.userId,
            token_hash: tokenHash(input.challengeToken),
          });

          return { recipient: toRecipientDto(result.recipient) };
        },
      });
    } catch (error) {
      throwRecipientError(error);
    }
  }

  return { startConfirmation, confirm };
}
