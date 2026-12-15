import type { z } from "zod";
import type { ApiKeyPermission, MemberRole } from "./access.js";

export type AccessPolicy =
  | { kind: "public" }
  | { kind: "checkout_token" }
  | { kind: "mcp_token" }
  | { kind: "session"; verifiedEmail?: true }
  | {
      kind: "merchant";
      verifiedEmail: true;
      roles: MemberRole[];
      apiKeyPermission?: ApiKeyPermission;
    };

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
    consumes?: string[];
    body?: z.ZodType;
    responseContentTypes?: Partial<Record<number, string>>;
    response: Record<number, z.ZodType>;
  };
}

export type ContractGroup = Record<string, HttpContract>;
