import { ChatReadToolSchema } from "@atlas/contract";
import type { DatabaseClient, Session, User } from "@atlas/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import { createChatAccess } from "../../../src/modules/chat/access.js";
import { createChatGrants } from "../../../src/modules/chat/grants.js";

const mocks = vi.hoisted(() => ({
  findUserById: vi.fn(),
  findActiveUserSessionById: vi.fn(),
  findMerchantForUser: vi.fn(),
}));
vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  ...mocks,
}));

const userId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const merchantId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const sessionId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000003";
const date = new Date("2026-01-01T00:00:00Z");
const user: User = {
  id: userId,
  email: "synthetic@example.invalid",
  full_name: "Synthetic user",
  phone: null,
  preferred_lang: "fr",
  email_verified_at: date,
  disabled_at: null,
  password_changed_at: null,
  created_at: date,
  updated_at: date,
};
const session: Session = {
  id: sessionId,
  user_id: userId,
  created_at: date,
  last_seen_at: date,
  revoked_at: null,
  idle_expires_at: new Date("2099-01-01"),
  expires_at: new Date("2099-01-02"),
};
const context: AuthContext = {
  principal: { kind: "session", user, session },
  merchant: { merchantId, mode: "test", role: "owner" },
};
const grants = createChatGrants(Buffer.alloc(32, 7));
const access = createChatAccess({ db: {} as DatabaseClient, grants });
const tool = ChatReadToolSchema.parse("list_wallets");

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findUserById.mockResolvedValue(user);
  mocks.findActiveUserSessionById.mockResolvedValue(session);
  mocks.findMerchantForUser.mockResolvedValue({ id: merchantId, membership_role: "owner" });
});

async function issue(channel: "chat" | "voice" = "chat") {
  const scope = await access.issueScope(context, channel);
  return { authorization: `Bearer ${scope.toolToken}` };
}

describe("chat grant authorization through feature-owned access helpers", () => {
  it.each(["chat", "voice"] as const)(
    "restores current membership for a signed %s grant",
    async (channel) => {
      const headers = await issue(channel);
      mocks.findMerchantForUser.mockResolvedValue({ id: merchantId, membership_role: "viewer" });
      const restored = await access.authenticateTool(headers, tool);
      expect(restored.principal).toEqual({ kind: "session", user, session });
      expect(restored.merchant).toEqual({ merchantId, mode: "test", role: "viewer" });
      expect(mocks.findActiveUserSessionById).toHaveBeenLastCalledWith(
        expect.anything(),
        userId,
        sessionId,
      );
    },
  );

  it("rejects a valid grant after its session is revoked", async () => {
    const headers = await issue();
    mocks.findActiveUserSessionById.mockResolvedValue(undefined);
    await expect(access.authenticateTool(headers, tool)).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
  });

  it("rejects a valid grant after merchant membership is removed", async () => {
    const headers = await issue();
    mocks.findMerchantForUser.mockResolvedValue(undefined);
    await expect(access.authenticateTool(headers, tool)).rejects.toMatchObject({
      code: "forbidden",
      message: "Merchant access is no longer available.",
    });
  });

  it.each([
    { user: { ...user, disabled_at: date }, code: "unauthorized" },
    { user: { ...user, email_verified_at: null }, code: "forbidden" },
  ])("rechecks user eligibility after grant issuance: $code", async (changed) => {
    const headers = await issue();
    mocks.findUserById.mockResolvedValue(changed.user);
    await expect(access.authenticateTool(headers, tool)).rejects.toHaveProperty(
      "code",
      changed.code,
    );
  });

  it("rejects a tampered grant before reading merchant or user state", async () => {
    const headers = await issue();
    vi.clearAllMocks();
    const invalid = { authorization: `${headers.authorization}x` };
    await expect(access.authenticateTool(invalid, tool)).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
    expect(mocks.findUserById).not.toHaveBeenCalled();
    expect(mocks.findMerchantForUser).not.toHaveBeenCalled();
  });
});
