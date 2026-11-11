import { expect, it } from "vitest";
import {
  LoginBodySchema,
  RegisterBodySchema,
  ResetPasswordBodySchema,
  VerifyLoginMfaBodySchema,
} from "../../src/auth/requests.js";
import {
  AuthenticationResponseSchema,
  LoginResponseSchema,
  MfaRecoveryCodesResponseSchema,
} from "../../src/auth/responses.js";
import { session, timestamp, token, user } from "../support/fixtures.js";

it("accepts credentials without trimming or rewriting passwords", () => {
  const body = {
    email: "seller@example.invalid",
    fullName: "Synthetic Seller",
    password: "  synthetic passphrase  ",
  };
  expect(RegisterBodySchema.parse(body)).toEqual(body);
  expect(LoginBodySchema.safeParse({ email: body.email, password: "a" }).success).toBe(true);
  for (const extra of [
    { role: "owner" },
    { emailVerifiedAt: timestamp },
    { passwordHash: "private" },
  ]) {
    expect(RegisterBodySchema.safeParse({ ...body, ...extra }).success).toBe(false);
  }
  expect(RegisterBodySchema.safeParse({ ...body, password: "short" }).success).toBe(false);
  expect(RegisterBodySchema.safeParse({ ...body, password: "😀".repeat(600) }).success).toBe(false);
});

it("binds password resets and MFA to server-issued tokens instead of supplied user ids", () => {
  expect(
    ResetPasswordBodySchema.safeParse({ token, password: "synthetic-passphrase" }).success,
  ).toBe(true);
  expect(
    ResetPasswordBodySchema.safeParse({ token, password: "synthetic-passphrase", userId: "victim" })
      .success,
  ).toBe(false);
  expect(
    VerifyLoginMfaBodySchema.safeParse({
      challengeToken: token,
      proof: { method: "totp", code: "000000" },
    }).success,
  ).toBe(true);
  for (const code of [0, "12345", "1234567", "abc123", "000000\n"]) {
    expect(
      VerifyLoginMfaBodySchema.safeParse({ challengeToken: token, proof: { method: "totp", code } })
        .success,
    ).toBe(false);
  }
});

it("separates completed authentication from an MFA challenge and excludes credential hashes", () => {
  const authenticated = { user, session, token, tokenType: "Bearer" };
  expect(AuthenticationResponseSchema.safeParse(authenticated).success).toBe(true);
  expect(
    LoginResponseSchema.safeParse({
      mfaRequired: true,
      challengeToken: token,
      expiresAt: timestamp,
    }).success,
  ).toBe(true);
  expect(
    AuthenticationResponseSchema.safeParse({
      mfaRequired: true,
      challengeToken: token,
      expiresAt: timestamp,
    }).success,
  ).toBe(false);
  expect(
    AuthenticationResponseSchema.safeParse({
      ...authenticated,
      user: { ...user, passwordHash: "private" },
    }).success,
  ).toBe(false);
  expect(
    MfaRecoveryCodesResponseSchema.safeParse({ recoveryCodes: ["synthetic-recovery-code-0001"] })
      .success,
  ).toBe(true);
});
