import type {
  DatabaseClient,
  DatabaseTransaction,
  Membership,
  Merchant,
  MerchantForUser,
  User,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  lockVerifiedUser,
  requireVerifiedUser,
} from "../../../../src/modules/auth/identity/index.js";
import {
  lockMerchantAccess,
  requireMerchantAccess,
} from "../../../../src/modules/merchants/access/index.js";

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  findUserById: vi.fn(),
  lockUserForAuthorization: vi.fn(),
  findMerchantForUser: vi.fn(),
  lockMerchantById: vi.fn(),
  findMerchantMember: vi.fn(),
}));

vi.mock("@atlas/db", async (original) => {
  const record =
    (name: string, fn: (...args: unknown[]) => unknown) =>
    (...args: unknown[]) => {
      mocks.calls.push(name);
      return fn(...args);
    };
  return {
    ...(await original<typeof import("@atlas/db")>()),
    findUserById: record("findUserById", mocks.findUserById),
    lockUserForAuthorization: record("lockUserForAuthorization", mocks.lockUserForAuthorization),
    findMerchantForUser: record("findMerchantForUser", mocks.findMerchantForUser),
    lockMerchantById: record("lockMerchantById", mocks.lockMerchantById),
    findMerchantMember: record("findMerchantMember", mocks.findMerchantMember),
  };
});

const db = {} as DatabaseClient;
const trx = {} as DatabaseTransaction;
const userId = "00000000-0000-4000-8000-000000000001";
const merchantId = "00000000-0000-4000-8000-000000000002";
const createdAt = new Date("2026-01-01T00:00:00Z");

const user: User = {
  id: userId,
  email: "owner@example.invalid",
  full_name: "Synthetic Owner",
  phone: null,
  preferred_lang: "fr",
  email_verified_at: createdAt,
  disabled_at: null,
  password_changed_at: null,
  created_at: createdAt,
  updated_at: createdAt,
};
const merchant: Merchant = {
  id: merchantId,
  type: "auto_entrepreneur",
  status: "approved",
  legal_name: "Synthetic Merchant",
  display_name: "Synthetic Shop",
  ice: null,
  identifiant_fiscal: null,
  vat_status: "unknown",
  vat_exemption_reason: null,
  vat_exemption_reference: null,
  rc_number: null,
  ae_number: "AE-000001",
  activity: null,
  city: null,
  logo_url: null,
  approved_at: createdAt,
  created_at: createdAt,
  updated_at: createdAt,
};
const membership = (role: Membership["role"]): Membership => ({
  merchant_id: merchantId,
  user_id: userId,
  role,
  created_at: createdAt,
});
const merchantForUser = (role: MerchantForUser["membership_role"]): MerchantForUser => ({
  ...merchant,
  membership_role: role,
});

async function errorCode(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(AppError);
  return (error as AppError).code;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0;
  mocks.findUserById.mockResolvedValue(user);
  mocks.lockUserForAuthorization.mockResolvedValue(user);
  mocks.findMerchantForUser.mockResolvedValue(merchantForUser("owner"));
  mocks.lockMerchantById.mockResolvedValue(merchant);
  mocks.findMerchantMember.mockResolvedValue(membership("owner"));
});

describe.each([
  {
    name: "requireVerifiedUser",
    load: mocks.findUserById,
    check: () => requireVerifiedUser(db, userId),
  },
  {
    name: "lockVerifiedUser",
    load: mocks.lockUserForAuthorization,
    check: () => lockVerifiedUser(trx, userId),
  },
])("$name", ({ load, check }) => {
  it("returns an enabled, verified user", async () => {
    await expect(check()).resolves.toEqual(user);
  });

  it.each([
    ["an unknown user", undefined, "unauthorized"],
    ["a disabled user", { ...user, disabled_at: createdAt }, "unauthorized"],
    ["an unverified email", { ...user, email_verified_at: null }, "forbidden"],
  ])("rejects %s", async (_case, loaded, code) => {
    load.mockResolvedValue(loaded);

    expect(await errorCode(check())).toBe(code);
  });
});

describe("requireMerchantAccess", () => {
  it("returns the merchant when the member's role is allowed", async () => {
    mocks.findMerchantForUser.mockResolvedValue(merchantForUser("admin"));

    await expect(
      requireMerchantAccess(db, userId, merchantId, ["owner", "admin"]),
    ).resolves.toEqual(merchantForUser("admin"));
    expect(mocks.findMerchantForUser).toHaveBeenCalledWith(db, merchantId, userId);
  });

  it("checks the user before looking up the merchant", async () => {
    mocks.findUserById.mockResolvedValue({ ...user, email_verified_at: null });

    expect(await errorCode(requireMerchantAccess(db, userId, merchantId, ["owner"]))).toBe(
      "forbidden",
    );
    expect(mocks.findMerchantForUser).not.toHaveBeenCalled();
  });

  it("hides merchants the user is not a member of", async () => {
    mocks.findMerchantForUser.mockResolvedValue(undefined);

    expect(await errorCode(requireMerchantAccess(db, userId, merchantId, ["owner"]))).toBe(
      "not_found",
    );
  });

  it("rejects roles outside the route policy", async () => {
    mocks.findMerchantForUser.mockResolvedValue(merchantForUser("viewer"));

    expect(await errorCode(requireMerchantAccess(db, userId, merchantId, ["owner", "admin"]))).toBe(
      "forbidden",
    );
  });
});

describe("lockMerchantAccess", () => {
  it("locks the merchant before the user, then reads the membership in the same transaction", async () => {
    await lockMerchantAccess(trx, userId, merchantId, ["owner"]);

    expect(mocks.calls).toEqual([
      "lockMerchantById",
      "lockUserForAuthorization",
      "findMerchantMember",
    ]);
    expect(mocks.lockMerchantById).toHaveBeenCalledWith(trx, merchantId);
    expect(mocks.lockUserForAuthorization).toHaveBeenCalledWith(trx, userId);
    expect(mocks.findMerchantMember).toHaveBeenCalledWith(trx, merchantId, userId);
  });

  it("uses the freshly locked membership role", async () => {
    mocks.findMerchantMember.mockResolvedValue(membership("admin"));

    await expect(lockMerchantAccess(trx, userId, merchantId, ["admin"])).resolves.toEqual(
      merchantForUser("admin"),
    );
  });

  it("rejects an unknown merchant without reading memberships", async () => {
    mocks.lockMerchantById.mockResolvedValue(undefined);

    expect(await errorCode(lockMerchantAccess(trx, userId, merchantId, ["owner"]))).toBe(
      "not_found",
    );
    expect(mocks.findMerchantMember).not.toHaveBeenCalled();
  });

  it("rejects a membership removed before the lock", async () => {
    mocks.findMerchantMember.mockResolvedValue(undefined);

    expect(await errorCode(lockMerchantAccess(trx, userId, merchantId, ["owner"]))).toBe(
      "not_found",
    );
  });

  it("rejects a role downgraded before the lock", async () => {
    mocks.findMerchantMember.mockResolvedValue(membership("viewer"));

    expect(await errorCode(lockMerchantAccess(trx, userId, merchantId, ["owner", "admin"]))).toBe(
      "forbidden",
    );
  });

  it("rejects a user disabled before the lock", async () => {
    mocks.lockUserForAuthorization.mockResolvedValue({ ...user, disabled_at: createdAt });

    expect(await errorCode(lockMerchantAccess(trx, userId, merchantId, ["owner"]))).toBe(
      "unauthorized",
    );
    expect(mocks.findMerchantMember).not.toHaveBeenCalled();
  });
});
