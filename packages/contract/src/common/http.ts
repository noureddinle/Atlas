import type { z } from "zod";
import type { ApiKeyPermission, MemberRole } from "./access.js";

/** Declarative requirements. Registering a route does not enforce its access policy. */
export type AccessPolicy =
  | { kind: "public" }
  | { kind: "checkout_token" }
  | { kind: "session"; verifiedEmail?: true }
  | {
      kind: "merchant";
      verifiedEmail: true;
      roles: MemberRole[];
      apiKeyPermission?: ApiKeyPermission;
    };

/** Framework-free shape; `satisfies` retains each route's concrete Zod types. */
export interface HttpContract {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  url: string;
  config: { access: AccessPolicy };
  schema: {
    operationId: string;
    tags: string[];
    summary: string;
    security: Record<string, string[]>[];
    headers?: z.ZodType;
    params?: z.ZodType;
    querystring?: z.ZodType;
    body?: z.ZodType;
    responseContentTypes?: Partial<Record<number, string>>;
    response: Record<number, z.ZodType>;
  };
}

export type ContractGroup = Record<string, HttpContract>;
