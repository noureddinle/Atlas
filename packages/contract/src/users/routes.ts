import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { authenticatedErrorResponses, conflictErrorResponses } from "../common/responses.js";
import { UpdateUserProfileBodySchema } from "./requests.js";
import { UserResponseSchema } from "./responses.js";

export const usersContract = {
  current: {
    method: "GET",
    url: "/v1/users/me",
    config: { access: { kind: "session" } },
    schema: {
      operationId: "usersCurrent",
      tags: ["users"],
      summary: "Current",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      response: { ...authenticatedErrorResponses, 200: UserResponseSchema },
    },
  },
  updateProfile: {
    method: "PATCH",
    url: "/v1/users/me",
    config: { access: { kind: "session" } },
    schema: {
      operationId: "usersUpdateProfile",
      tags: ["users"],
      summary: "Update profile",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      body: UpdateUserProfileBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: UserResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
