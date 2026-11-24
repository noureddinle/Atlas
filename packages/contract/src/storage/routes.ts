import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  authenticatedErrorResponses,
  type ContractGroup,
  conflictErrorResponses,
  DeletedResponseSchema,
  EmptyBodySchema,
  MerchantParamsSchema,
} from "../common/index.js";
import {
  CreateStorageFileBodySchema,
  ListStorageFilesQuerySchema,
  StorageFileParamsSchema,
} from "./requests.js";
import {
  CreateStorageFileResponseSchema,
  StorageFileDownloadResponseSchema,
  StorageFileListResponseSchema,
  StorageFileResponseSchema,
} from "./responses.js";

export const storageContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/storage/files",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
      },
    },
    schema: {
      operationId: "storageFilesCreate",
      tags: ["storage"],
      summary: "Create file and temporary upload instructions",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: CreateStorageFileBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: CreateStorageFileResponseSchema,
      },
    },
  },

  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/storage/files",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "storageFilesList",
      tags: ["storage"],
      summary: "List file metadata",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: ListStorageFilesQuerySchema,
      response: { ...authenticatedErrorResponses, 200: StorageFileListResponseSchema },
    },
  },

  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/storage/files/:fileId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "storageFilesGet",
      tags: ["storage"],
      summary: "Get file metadata",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: StorageFileParamsSchema,
      response: { ...authenticatedErrorResponses, 200: StorageFileResponseSchema },
    },
  },

  complete: {
    method: "POST",
    url: "/v1/merchants/:merchantId/storage/files/:fileId/complete",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
      },
    },
    schema: {
      operationId: "storageFilesComplete",
      tags: ["storage"],
      summary: "Verify an uploaded file and complete its registration",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: StorageFileParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: StorageFileResponseSchema,
      },
    },
  },

  download: {
    method: "GET",
    url: "/v1/merchants/:merchantId/storage/files/:fileId/download",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "storageFilesDownload",
      tags: ["storage"],
      summary: "Get temporary download instructions for an available file",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: StorageFileParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: StorageFileDownloadResponseSchema,
      },
    },
  },

  delete: {
    method: "DELETE",
    url: "/v1/merchants/:merchantId/storage/files/:fileId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
      },
    },
    schema: {
      operationId: "storageFilesDelete",
      tags: ["storage"],
      summary: "Delete an eligible file",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: StorageFileParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: DeletedResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
