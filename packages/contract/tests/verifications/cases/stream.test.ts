import { describe, expect, it } from "vitest";
import {
  VerificationCaseStreamEventSchema,
  verificationCasesContract,
} from "../../../src/index.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const at = "2026-11-16T00:00:00.000Z";
const verification = {
  id,
  kind: "kyc",
  status: "pending",
  providerEnvironment: "sandbox",
  hostedUrl: "https://verification.invalid/kyc/synthetic",
  hostedUrlExpiresAt: at,
  createdAt: at,
  updatedAt: at,
};
const snapshot = { type: "verification.case.snapshot", data: { verification } };

describe("verification case SSE contracts", () => {
  it("round-trips the existing authorized case response", () => {
    expect(VerificationCaseStreamEventSchema.parse(JSON.parse(JSON.stringify(snapshot)))).toEqual(
      snapshot,
    );
  });

  it.each([
    { ...snapshot, leaseToken: "private" },
    { ...snapshot, data: { verification, facts: { companyFound: true } } },
    { ...snapshot, data: { verification: { ...verification, subjectUserId: id } } },
    { ...snapshot, data: { verification: { ...verification, hostedUrlEncrypted: "private" } } },
    { ...snapshot, data: { verification: { ...verification, providerStatus: "private" } } },
    { ...snapshot, data: { verification: { ...verification, mode: "test" } } },
    { ...snapshot, data: { verification: { ...verification, providerEnvironment: "test" } } },
    { ...snapshot, data: { verification: { ...verification, status: "invented" } } },
    {
      type: "verification.case.stream.error",
      data: { code: "stream_unavailable", message: "private" },
    },
    { type: "verification.case.stream.error", data: { code: "provider_rejected" } },
  ])("rejects private fields, mixed scopes and unsupported states: %j", (event) => {
    expect(VerificationCaseStreamEventSchema.safeParse(event).success).toBe(false);
  });

  it.each(["access_denied", "stream_unavailable"])("accepts safe error %s", (code) => {
    const event = { type: "verification.case.stream.error", data: { code } };
    expect(VerificationCaseStreamEventSchema.parse(event)).toEqual(event);
  });

  it("requires owner/admin session access and preserves the existing JSON read", () => {
    const route = verificationCasesContract.stream;
    expect(route.url).toBe(`${verificationCasesContract.get.url}/stream`);
    expect(route.config.access).toEqual(verificationCasesContract.get.config.access);
    expect(route.schema.security).toEqual([{ sessionBearer: [] }, { sessionCookie: [] }]);
    expect(route.schema.headers.safeParse({}).success).toBe(false);
    expect(
      route.schema.headers.safeParse({ authorization: "Bearer synthetic-session" }).success,
    ).toBe(true);
    expect(route.schema.headers.safeParse({ cookie: "session=synthetic" }).success).toBe(true);
    expect(route.schema.responseContentTypes).toEqual({ 200: "text/event-stream" });
    expect(route.schema.response[200].parse("wire frame")).toBe("wire frame");
    expect(route.schema.response[200].safeParse(snapshot).success).toBe(false);
    expect(verificationCasesContract.get.schema.response[200].parse(snapshot.data)).toEqual(
      snapshot.data,
    );
    expect(
      route.schema.response[401].parse({
        error: { code: "unauthorized", message: "Authentication failed." },
      }),
    ).toHaveProperty("error.code", "unauthorized");
  });
});
