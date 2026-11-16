import { UNKNOWN_KYB_FACTS, UuidSchema, type VerificationCaseKind } from "@software/contract";
import { Webhook } from "svix";
import {
  type VerificationHostedLink,
  type VerificationProvider,
  VerificationProviderError,
} from "../../verifications/hosted.js";
import { mapVoveStatus } from "./status.js";

const KYB_PREFIX = "/kyb";
export interface VoveProviderOptions {
  apiKey: string;
  publicKey: string;
  webhookSecret: string;
  apiUrl?: string;
  webUrl?: string;
  kybFlowId?: string;
  kycFlowId?: string;
  fetch?: typeof fetch;
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new VerificationProviderError("invalid_response");
  return value as Record<string, unknown>;
}
function string(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 16384)
    throw new VerificationProviderError("invalid_response");
  return value;
}

/** Sandbox-only adapter. Business facts stay unknown until an actual fixture confirms their mapping. */
export function createVoveProvider(options: VoveProviderOptions): VerificationProvider {
  const apiUrl = options.apiUrl ?? "https://api.voveid.net";
  const webUrl = options.webUrl ?? "https://web.voveid.net";
  if (apiUrl !== "https://api.voveid.net" || webUrl !== "https://web.voveid.net")
    throw new Error("VOVE integration only supports sandbox origins");
  const send = options.fetch ?? fetch;

  async function request(
    path: string,
    method: "GET" | "POST",
    body: object | undefined,
    signal?: AbortSignal,
  ) {
    try {
      const response = await send(`${apiUrl}${path}`, {
        method,
        redirect: "error",
        headers: { "x-api-key": options.apiKey, "content-type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.any([AbortSignal.timeout(15000), ...(signal ? [signal] : [])]),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new VerificationProviderError("unavailable", response.status);
      }
      if (!response.body) throw new VerificationProviderError("invalid_response");
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let length = 0;
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          length += part.value.byteLength;
          if (length > 1024 * 1024) throw new VerificationProviderError("invalid_response");
          chunks.push(part.value);
        }
      } finally {
        await reader.cancel();
      }
      return object(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof VerificationProviderError) throw error;
      // No fetch errors, URLs, response bodies or credentials escape the adapter.
      throw new VerificationProviderError("unavailable");
    }
  }

  async function createHostedLink(
    ref: string,
    kind: VerificationCaseKind,
    signal?: AbortSignal,
  ): Promise<VerificationHostedLink> {
    const refId = UuidSchema.parse(ref).toLowerCase();
    const started = Date.now();
    const flow = kind === "kyb" ? options.kybFlowId : options.kycFlowId;
    const body =
      kind === "kyb"
        ? { refId, ...(flow ? { flow } : {}) }
        : { refId, ...(flow ? { flowId: flow } : {}) };
    const result = await request(
      kind === "kyb" ? `${KYB_PREFIX}/case` : "/v2/sessions",
      "POST",
      body,
      signal,
    );
    if (result.success === false) throw new VerificationProviderError("invalid_response");
    const token = string(result.token);
    const url = new URL(kind === "kyb" ? "/kyb" : "/", webUrl);
    url.searchParams.set("authToken", token);
    url.searchParams.set("publicKey", options.publicKey);
    url.searchParams.set("environment", "Sandbox");
    // Provider defaults, conservatively measured from request start.
    return {
      hostedUrl: url.href,
      expiresAt: new Date(started + (kind === "kyb" ? 86400 : 1800) * 1000),
    };
  }

  return {
    code: "vove",
    environment: "sandbox",
    supportsLinkRenewal: (kind) => kind === "kyc",
    createHostedLink,
    async recoverHostedLink(_refId, _kind, _signal) {
      // No documented API for recovering a lost hosted token. Never repeat a business POST.
      return null;
    },
    async renewHostedLink(refId, kind, signal) {
      if (kind !== "kyc") throw new VerificationProviderError("renewal_unavailable");
      return createHostedLink(refId, kind, signal);
    },
    async getEvidence(refId, kind, signal) {
      UuidSchema.parse(refId);
      const result = await request(
        kind === "kyb"
          ? `${KYB_PREFIX}/case/${encodeURIComponent(refId)}/details`
          : `/v2/users/${encodeURIComponent(refId)}`,
        "GET",
        undefined,
        signal,
      );
      const resource = kind === "kyb" && result.case !== undefined ? object(result.case) : result;
      // URL scopes the fetch, and an explicit returned binding must agree.
      if (resource.refId !== undefined && resource.refId !== refId)
        throw new VerificationProviderError("invalid_response");
      const providerStatus = string(resource.status);
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(providerStatus))
        throw new VerificationProviderError("invalid_response");
      return {
        refId,
        providerStatus,
        status: mapVoveStatus(kind, providerStatus),
        facts: kind === "kyb" ? { ...UNKNOWN_KYB_FACTS } : null,
        fixableReasons: [],
      };
    },
    verifyWebhook(body, headers) {
      try {
        const value = (key: string) => {
          const h = headers[key];
          if (typeof h !== "string") throw new Error();
          return h;
        };
        const eventId = value("svix-id");
        new Webhook(options.webhookSecret).verify(body, {
          "svix-id": eventId,
          "svix-timestamp": value("svix-timestamp"),
          "svix-signature": value("svix-signature"),
        });
        const event = object(JSON.parse(body.toString("utf8")));
        const data = event.data === undefined ? undefined : object(event.data);
        const refId = UuidSchema.parse(event.refId ?? data?.refId).toLowerCase();
        if (event.refId !== undefined && data?.refId !== undefined && event.refId !== data.refId)
          throw new Error();
        if (!/^[!-~]{1,255}$/.test(eventId)) throw new Error();
        return { refId, eventId };
      } catch {
        throw new VerificationProviderError("invalid_signature");
      }
    },
  };
}
