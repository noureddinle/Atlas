import { getConfig } from "@atlas/config";
import type { ChatRunProgressEvent } from "@atlas/contract";
import { LocalKeyProvider } from "@atlas/crypto";
import type { DatabaseClient, StoredChatRun } from "@atlas/db";
import { Cache, MemoryCacheStore, ResourceChangeHub } from "@atlas/infra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppRuntime } from "../../../src/app/runtime.js";
import { createAppServices } from "../../../src/app/services.js";
import { createMcpResource } from "../../../src/http/index.js";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import { createApiCrypto } from "../../../src/modules/crypto/index.js";

const mocks = vi.hoisted(() => ({
  findActiveUserSessionById: vi.fn(),
  findUserChatRun: vi.fn(),
  hasChatRunLease: vi.fn(),
  authorizeMerchantRead: vi.fn(),
  readProgress: vi.fn(),
}));

vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  findActiveUserSessionById: mocks.findActiveUserSessionById,
  findUserChatRun: mocks.findUserChatRun,
  hasChatRunLease: mocks.hasChatRunLease,
}));
vi.mock("../../../src/modules/merchants/access/index.js", async (original) => ({
  ...(await original<typeof import("../../../src/modules/merchants/access/index.js")>()),
  authorizeMerchantRead: mocks.authorizeMerchantRead,
}));

const merchantId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const userId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const jobId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000003";
const sessionId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000004";
const originalSessionId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000005";
const at = new Date("2026-11-14T00:00:00.000Z");
const run = {
  id: jobId,
  merchant_id: merchantId,
  user_id: userId,
  session_id: originalSessionId,
  status: "running",
  attempts: 2,
  lease_token: "private-processing-lease",
  request_encrypted: "private-request-ciphertext",
  result_encrypted: null,
  created_at: at,
  updated_at: at,
  started_at: at,
  completed_at: null,
  failure_code: null,
} as StoredChatRun;
const context = {
  principal: { kind: "session", user: { id: userId }, session: { id: sessionId } },
  merchant: { merchantId, role: "owner" },
} as AuthContext;
const progress: ChatRunProgressEvent = {
  type: "chat.run.progress",
  data: { chatRunId: jobId, attempt: 2, sequence: 4, text: "Synthetic partial reply" },
};
const config = getConfig({
  DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1:1/software_test",
  AI_SERVICE_URL: "http://localhost:8000",
  AI_SERVICE_SECRET: "synthetic-test-internal-secret-value",
  CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
  BLIND_INDEX_KEY: "d".repeat(64),
  ENCRYPTION_KEY: "a".repeat(64),
  CRYPTO_KEY_PROVIDER: "local",
  API_KEY_PEPPER: "b".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
});
const crypto = createApiCrypto({
  apiKeyPepper: Buffer.alloc(32, 1),
  blindIndexKey: Buffer.alloc(32, 2),
  keyProvider: new LocalKeyProvider({
    keys: { test: Buffer.alloc(32, 3) },
    currentKeyId: "test",
  }),
});

function compose() {
  const changes = new ResourceChangeHub();
  const runtime = {
    mcp: createMcpResource("https://api.example.test"),
    config,
    db: {} as DatabaseClient,
    crypto,
    jobs: {
      send: vi.fn(),
      healthCheck: () => ({
        name: "jobs",
        critical: true,
        check: vi.fn().mockResolvedValue(undefined),
      }),
    },
    readinessState: { acceptingWork: true },
    cache: new Cache({ store: new MemoryCacheStore(), namespace: "test", defaultTtlMs: 1000 }),
    paymentLinksConfig: { PAYMENT_LINK_PUBLIC_BASE_URL: "https://pay.example.invalid/l/" },
    chatProgress: { read: mocks.readProgress },
    resourceChanges: {
      source: changes,
      start() {},
      async close() {
        changes.close();
      },
    },
  } as unknown as AppRuntime;
  const access = {
    authService: {},
    checkoutService: { openPaymentLink: vi.fn() },
  } as unknown as Parameters<typeof createAppServices>[2];

  return createAppServices(runtime, {}, access).chatService;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.authorizeMerchantRead.mockResolvedValue(undefined);
  mocks.findActiveUserSessionById.mockResolvedValue({ id: sessionId });
  mocks.findUserChatRun.mockResolvedValue(run);
  mocks.hasChatRunLease.mockResolvedValue(true);
  mocks.readProgress.mockResolvedValue(progress);
});
afterEach(() => crypto.fieldEncryptor.clearCache());

describe("chat progress service composition", () => {
  it("passes the runtime reader through bootstrap and the service to the authorized SSE loop", async () => {
    const controller = new AbortController();
    const source = await compose().streamRun(context, jobId, controller.signal);
    const iterator = source[Symbol.asyncIterator]();

    try {
      expect(mocks.readProgress).toHaveBeenCalledWith({
        merchantId,
        chatRunId: jobId,
        userId,
        sessionId: originalSessionId,
        attempt: 2,
      });
      const snapshot = await iterator.next();
      expect(snapshot.value).toMatchObject({
        type: "chat.run.snapshot",
        data: { run: { id: jobId, status: "running" } },
      });
      expect((await iterator.next()).value).toEqual(progress);
      expect(JSON.stringify(snapshot.value)).not.toContain("private-");
      expect(mocks.hasChatRunLease).toHaveBeenCalledTimes(4);
    } finally {
      controller.abort();
      await iterator.return?.();
    }
  });

  it("keeps authorized run snapshots available when the progress reader fails", async () => {
    mocks.readProgress.mockRejectedValue(new Error("private cache diagnostic"));
    const controller = new AbortController();
    const source = await compose().streamRun(context, jobId, controller.signal);
    const iterator = source[Symbol.asyncIterator]();

    try {
      expect(mocks.readProgress).toHaveBeenCalledTimes(1);
      const snapshot = await iterator.next();
      expect(snapshot.value).toMatchObject({ type: "chat.run.snapshot" });
      expect(JSON.stringify(snapshot.value)).not.toContain("private");
    } finally {
      controller.abort();
      await iterator.return?.();
    }
  });
});
