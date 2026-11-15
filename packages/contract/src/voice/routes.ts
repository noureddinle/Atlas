import { AuthorizationHeadersSchema } from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses, EmptyBodySchema } from "../common/responses.js";
import { VoiceTokenResponseSchema } from "./responses.js";

export const voiceContract = {
  createToken: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/assistant/voice-token",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "voiceCreateToken",
      tags: ["voice"],
      summary: "Create token",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: EmptyBodySchema,
      response: { ...authenticatedErrorResponses, 201: VoiceTokenResponseSchema },
    },
  },
} satisfies ContractGroup;
