import {
  type AuthenticatedMutationHeaders,
  type CreateStorageFileBody,
  type CreateStorageFileResponse,
  type DeletedResponse,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListStorageFilesQuery,
  type MerchantParams,
  type StorageFileDownloadResponse,
  type StorageFileListResponse,
  type StorageFileParams,
  type StorageFileResponse,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { StorageService } from "./service.js";

export function createStorageHandlers(service: StorageService) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: CreateStorageFileBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<CreateStorageFileResponse> {
    reply.header("Cache-Control", "no-store");

    const response = await service.create(
      request.auth,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  async function list(
    request: FastifyRequest<{
      Params: MerchantParams;
      Querystring: ListStorageFilesQuery;
    }>,
    reply: FastifyReply,
  ): Promise<StorageFileListResponse> {
    reply.header("Cache-Control", "no-store");

    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: StorageFileParams;
    }>,
    reply: FastifyReply,
  ): Promise<StorageFileResponse> {
    reply.header("Cache-Control", "no-store");

    return service.get(request.auth, request.params.fileId);
  }

  async function complete(
    request: FastifyRequest<{
      Params: StorageFileParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<StorageFileResponse> {
    reply.header("Cache-Control", "no-store");

    return service.complete(
      request.auth,
      request.params.fileId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function download(
    request: FastifyRequest<{
      Params: StorageFileParams;
    }>,
    reply: FastifyReply,
  ): Promise<StorageFileDownloadResponse> {
    reply.header("Cache-Control", "no-store");

    return service.download(request.auth, request.params.fileId);
  }

  async function remove(
    request: FastifyRequest<{
      Params: StorageFileParams;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<DeletedResponse> {
    reply.header("Cache-Control", "no-store");

    return service.remove(
      request.auth,
      request.params.fileId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { create, list, get, complete, download, remove };
}

export type StorageHandlers = ReturnType<typeof createStorageHandlers>;
