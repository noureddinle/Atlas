import { randomUUID } from "node:crypto";
import {
  type CreateWebhookEndpointBody,
  type CreateWebhookEndpointResponse,
  CreateWebhookEndpointResponseSchema,
  type DeletedResponse,
  DeletedResponseSchema,
  type ListWebhookEndpointsQuery,
  type RotateWebhookSecretResponse,
  RotateWebhookSecretResponseSchema,
  type UpdateWebhookEndpointBody,
  type WebhookEndpointListResponse,
  type WebhookEndpointResponse,
  WebhookEndpointResponseSchema,
  webhooksContract,
} from "@atlas/contract";
import { generateWebhookSecret } from "@atlas/crypto";
import {
  createWebhookEndpoint,
  disableWebhookEndpoint,
  enableWebhookEndpoint,
  findWebhookEndpointById,
  findWebhookEndpointCredentials,
  listWebhookEndpoints,
  rotateWebhookEndpointSecret,
  updateWebhookEndpoint,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeWebhookWrite, requireWebhookAccess } from "./access.js";
import { assertPublicWebhookDestination } from "./destination.js";
import { encryptWebhookSecret } from "./encryption.js";
import { throwWebhookError } from "./errors.js";
import { toWebhookEndpointDto } from "./mappers.js";
import { loadWebhookEndpoint } from "./resources.js";
import type { WebhooksServiceOptions } from "./service.js";
import {
  parseWebhookCreate,
  parseWebhookEndpointQuery,
  parseWebhookUpdate,
  parseWebhookUuid,
} from "./validation.js";

export function createWebhookEndpointsService({
  db,
  encryptor,
  lookupHost,
}: WebhooksServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateWebhookEndpointBody,
    key: string,
  ): Promise<CreateWebhookEndpointResponse> {
    const access = await requireWebhookAccess(db, context, "create");
    const input = parseWebhookCreate(body);
    // DNS I/O happens before opening the mutation transaction; delivery validates again.
    await assertPublicWebhookDestination(input.url, lookupHost);
    const { scope, actor } = access;
    const route = webhooksContract.create;
    try {
      return await executeIdempotently<CreateWebhookEndpointResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", scope.merchant_id),
        body: input,
        responseCode: 201,
        responseSchema: CreateWebhookEndpointResponseSchema,
        responseEncryption: encryptor,
        authorize: (trx) => authorizeWebhookWrite(trx, access, "create"),
        execute: async (trx) => {
          const endpointId = randomUUID();
          const signingSecret = generateWebhookSecret();
          // The row is inserted with the default encryption version.
          const secret = await encryptWebhookSecret(
            signingSecret,
            { ...scope, endpoint_id: endpointId },
            encryptor,
          );
          const endpoint = await createWebhookEndpoint(trx, {
            ...scope,
            actor,
            endpoint_id: endpointId,
            url: input.url,
            event_types: input.eventTypes,
            secret_encrypted: secret,
          });
          return { endpoint: toWebhookEndpointDto(endpoint), signingSecret };
        },
      });
    } catch (error) {
      throwWebhookError(error);
    }
  }

  async function list(
    context: AuthContext | null,
    query: ListWebhookEndpointsQuery,
  ): Promise<WebhookEndpointListResponse> {
    const { scope } = await requireWebhookAccess(db, context, "list");
    const input = parseWebhookEndpointQuery(query);
    const cursor =
      input.cursor === undefined
        ? undefined
        : parseWebhookUuid(input.cursor, "Invalid webhook endpoint cursor.");
    if (cursor !== undefined) {
      const endpoint = await findWebhookEndpointById(db, { ...scope, endpoint_id: cursor });
      if (!endpoint || (!input.includeInactive && !endpoint.active))
        throw new AppError("validation_error", "Invalid webhook endpoint cursor.");
    }
    const page = await listWebhookEndpoints(db, {
      ...scope,
      limit: input.limit,
      include_inactive: input.includeInactive,
      ...(cursor === undefined ? {} : { after_endpoint_id: cursor }),
    });
    return { items: page.items.map(toWebhookEndpointDto), nextCursor: page.next_cursor };
  }

  async function get(
    context: AuthContext | null,
    endpointId: string,
  ): Promise<WebhookEndpointResponse> {
    const { scope } = await requireWebhookAccess(db, context, "get");
    return {
      endpoint: toWebhookEndpointDto(
        await loadWebhookEndpoint(db, { ...scope, endpoint_id: parseWebhookUuid(endpointId) }),
      ),
    };
  }

  async function update(
    context: AuthContext | null,
    endpointId: string,
    body: UpdateWebhookEndpointBody,
    key: string,
  ): Promise<WebhookEndpointResponse> {
    const access = await requireWebhookAccess(db, context, "update");
    const { scope, actor } = access;
    const target = { ...scope, endpoint_id: parseWebhookUuid(endpointId) };
    const input = parseWebhookUpdate(body);
    let checkedUrl: string | undefined;
    if (input.url !== undefined || input.active === true) {
      checkedUrl = input.url ?? (await loadWebhookEndpoint(db, target)).url;
      await assertPublicWebhookDestination(checkedUrl, lookupHost);
    }
    const route = webhooksContract.update;
    try {
      return await executeIdempotently<WebhookEndpointResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", scope.merchant_id)
          .replace(":endpointId", target.endpoint_id),
        body: input,
        responseCode: 200,
        responseSchema: WebhookEndpointResponseSchema,
        authorize: (trx) => authorizeWebhookWrite(trx, access, "update"),
        execute: async (trx) => {
          let endpoint = await loadWebhookEndpoint(trx, target);
          if (input.active === true && input.url === undefined && endpoint.url !== checkedUrl) {
            throw new AppError("conflict", "Webhook URL changed. Refresh and retry.");
          }
          if (input.active === false && endpoint.active)
            endpoint = (await disableWebhookEndpoint(trx, { ...target, actor })).endpoint;
          const changeUrl = input.url !== undefined && input.url !== endpoint.url;
          const changeEvents =
            input.eventTypes !== undefined &&
            JSON.stringify(input.eventTypes) !== JSON.stringify([...endpoint.event_types].sort());
          if (changeUrl || changeEvents)
            endpoint = await updateWebhookEndpoint(trx, {
              ...target,
              actor,
              ...(input.url === undefined ? {} : { url: input.url }),
              ...(input.eventTypes === undefined ? {} : { event_types: input.eventTypes }),
            });
          if (input.active === true && !endpoint.active)
            endpoint = await enableWebhookEndpoint(trx, { ...target, actor });
          return { endpoint: toWebhookEndpointDto(endpoint) };
        },
      });
    } catch (error) {
      throwWebhookError(error);
    }
  }

  async function remove(
    context: AuthContext | null,
    endpointId: string,
    key: string,
  ): Promise<DeletedResponse> {
    const access = await requireWebhookAccess(db, context, "remove");
    const { scope, actor } = access;
    const target = { ...scope, endpoint_id: parseWebhookUuid(endpointId) };
    const route = webhooksContract.remove;
    try {
      return await executeIdempotently<DeletedResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", scope.merchant_id)
          .replace(":endpointId", target.endpoint_id),
        body: {},
        responseCode: 200,
        responseSchema: DeletedResponseSchema,
        authorize: (trx) => authorizeWebhookWrite(trx, access, "remove"),
        execute: async (trx) => {
          await disableWebhookEndpoint(trx, { ...target, actor });
          return { deleted: true };
        },
      });
    } catch (error) {
      throwWebhookError(error);
    }
  }

  async function rotateSecret(
    context: AuthContext | null,
    endpointId: string,
    key: string,
  ): Promise<RotateWebhookSecretResponse> {
    const access = await requireWebhookAccess(db, context, "rotateSecret");
    const { scope, actor } = access;
    const target = { ...scope, endpoint_id: parseWebhookUuid(endpointId) };
    const route = webhooksContract.rotateSecret;
    try {
      return await executeIdempotently<RotateWebhookSecretResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", scope.merchant_id)
          .replace(":endpointId", target.endpoint_id),
        body: {},
        responseCode: 200,
        responseSchema: RotateWebhookSecretResponseSchema,
        responseEncryption: encryptor,
        authorize: (trx) => authorizeWebhookWrite(trx, access, "rotateSecret"),
        execute: async (trx) => {
          const current = await findWebhookEndpointCredentials(trx, target);
          if (!current) throw new AppError("not_found", "Webhook endpoint not found.");
          const signingSecret = generateWebhookSecret();
          // The rotated secret is written into the same row, so it keeps the row's version.
          const secret = await encryptWebhookSecret(signingSecret, target, encryptor);
          await rotateWebhookEndpointSecret(trx, {
            ...target,
            actor,
            secret_encrypted: secret,
            expected_secret_encrypted: current.secret_encrypted,
          });
          return { signingSecret };
        },
      });
    } catch (error) {
      throwWebhookError(error);
    }
  }
  return { create, list, get, update, remove, rotateSecret };
}
