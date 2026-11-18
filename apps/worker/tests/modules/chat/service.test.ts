import type { ChatResponse } from "@software/contract";
import type { StoredChatRun } from "@software/db";
import { type ChatClient, PermanentJobError } from "@software/infra";
import { AppError } from "@software/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createChatService } from "../../../src/modules/chat/index.js";

const mocks = vi.hoisted(() => ({
  claimChatRun: vi.fn(),
  completeChatRun: vi.fn(),
  recordChatRunFailure: vi.fn(),
  findUserById: vi.fn(),
  findActiveUserSessionById: vi.fn(),
  findMerchantForUser: vi.fn(),
}));

vi.mock("@software/db", async (original) => ({
  ...(await original<typeof import("@software/db")>()),
  ...mocks,
}));

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const payload = {
  version: 1 as const,
  merchantId: id,
  mode: "test" as const,
  chatRunId: id,
};

const run = {
  id,
  merchant_id: id,
  mode: "test",
  user_id: id,
  session_id: id,
  request_encrypted: "synthetic-cipher",
  lease_token: id,
} as StoredChatRun;

const result: ChatResponse = {
  reply: "Synthetic answer",
  citations: [],
  actions: [],
};

function fixture() {
  const closed = vi.fn();

  const streamChat = vi.fn<ChatClient["streamChat"]>(async function* () {
    try {
      yield {
        type: "chat.reply.delta",
        data: { text: "Partial draft" },
      };
      yield {
        type: "chat.reply.complete",
        data: result,
      };
    } finally {
      closed();
    }
  });

  const issue = vi.fn(() => "fresh-synthetic-grant");
  const encryptResult = vi.fn(async () => "encrypted-result");

  const service = createChatService({
    db: {} as Parameters<typeof createChatService>[0]["db"],
    client: { streamChat },
    grants: { issue },
    encryption: {
      encryptRequest: vi.fn(),
      decryptRequest: vi.fn(async () => ({ message: "Private request" })),
      encryptResult,
      decryptResult: vi.fn(),
    },
  });

  return { service, streamChat, issue, encryptResult, closed };
}

beforeEach(() => {
  vi.resetAllMocks();

  mocks.claimChatRun.mockResolvedValue(run);
  mocks.completeChatRun.mockResolvedValue(true);
  mocks.recordChatRunFailure.mockResolvedValue("queued");
  mocks.findUserById.mockResolvedValue({
    disabled_at: null,
    email_verified_at: new Date(),
  });
  mocks.findActiveUserSessionById.mockResolvedValue({ id });
  mocks.findMerchantForUser.mockResolvedValue({
    membership_role: "owner",
  });
});

describe("chat worker streaming and fencing", () => {
  it("uses background capacity and persists the completed response", async () => {
    const { service, streamChat, encryptResult, closed } = fixture();
    const signal = new AbortController().signal;

    await expect(service.process(payload, signal)).resolves.toBe("succeeded");

    expect(streamChat).toHaveBeenCalledWith(
      {
        userId: id,
        merchantId: id,
        mode: "test",
        toolToken: "fresh-synthetic-grant",
      },
      { message: "Private request" },
      { workload: "background", signal },
    );

    expect(encryptResult).toHaveBeenCalledWith(expect.anything(), result);
    expect(mocks.completeChatRun).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        lease_token: id,
        result_encrypted: "encrypted-result",
      }),
    );
    expect(closed).toHaveBeenCalledTimes(1);
    expect(mocks.recordChatRunFailure).not.toHaveBeenCalled();
  });

  it("does not claim work after shutdown is requested", async () => {
    const { service, streamChat } = fixture();
    const controller = new AbortController();
    controller.abort();

    await expect(service.process(payload, controller.signal)).rejects.toThrow();

    expect(mocks.claimChatRun).not.toHaveBeenCalled();
    expect(streamChat).not.toHaveBeenCalled();
  });

  it("returns interrupted inference to the queue without publishing its result", async () => {
    const { service, streamChat, encryptResult } = fixture();
    const controller = new AbortController();
    const closed = vi.fn();

    streamChat.mockImplementationOnce(async function* () {
      try {
        yield {
          type: "chat.reply.delta",
          data: { text: "Partial" },
        };

        controller.abort();

        yield {
          type: "chat.reply.complete",
          data: result,
        };
      } finally {
        closed();
      }
    });

    await expect(service.process(payload, controller.signal)).rejects.toThrow("will be retried");

    expect(mocks.recordChatRunFailure).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ retry: true }),
    );
    expect(encryptResult).not.toHaveBeenCalled();
    expect(mocks.completeChatRun).not.toHaveBeenCalled();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it("retries a stream that ends without a completed response", async () => {
    const { service, streamChat, encryptResult } = fixture();

    streamChat.mockImplementationOnce(async function* () {
      yield {
        type: "chat.reply.delta",
        data: { text: "Partial" },
      };
    });

    await expect(service.process(payload, new AbortController().signal)).rejects.toThrow(
      "will be retried",
    );

    expect(mocks.recordChatRunFailure).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        retry: true,
        failure_code: "chat_unavailable",
      }),
    );
    expect(encryptResult).not.toHaveBeenCalled();
    expect(mocks.completeChatRun).not.toHaveBeenCalled();
  });

  it("does not publish a response after access is revoked during inference", async () => {
    const { service, encryptResult, closed } = fixture();

    mocks.findMerchantForUser
      .mockResolvedValueOnce({ membership_role: "owner" })
      .mockResolvedValueOnce(undefined);
    mocks.recordChatRunFailure.mockResolvedValue("failed");

    await expect(service.process(payload, new AbortController().signal)).rejects.toBeInstanceOf(
      PermanentJobError,
    );

    expect(mocks.recordChatRunFailure).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        retry: false,
        failure_code: "access_denied",
      }),
    );
    expect(encryptResult).not.toHaveBeenCalled();
    expect(mocks.completeChatRun).not.toHaveBeenCalled();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it("ignores a successful result after another attempt owns the lease", async () => {
    const { service } = fixture();
    mocks.completeChatRun.mockResolvedValue(false);

    await expect(service.process(payload, new AbortController().signal)).resolves.toBe("skipped");

    expect(mocks.recordChatRunFailure).not.toHaveBeenCalled();
  });

  it("does not retry an attempt whose lease was lost while inference failed", async () => {
    const { service, streamChat } = fixture();

    // biome-ignore lint/correctness/useYield: A provider may fail before emitting its first event.
    streamChat.mockImplementationOnce(async function* () {
      throw new AppError("service_unavailable", "Synthetic outage");
    });
    mocks.recordChatRunFailure.mockResolvedValue(undefined);

    await expect(service.process(payload, new AbortController().signal)).resolves.toBe("skipped");
  });

  it("uses a fresh grant for each retry without persisting tokens", async () => {
    const { service, streamChat, issue } = fixture();

    // biome-ignore lint/correctness/useYield: A provider may fail before emitting its first event.
    streamChat.mockImplementationOnce(async function* () {
      throw new AppError("service_unavailable", "Synthetic outage");
    });

    await expect(service.process(payload, new AbortController().signal)).rejects.toThrow(
      "will be retried",
    );

    await expect(service.process(payload, new AbortController().signal)).resolves.toBe("succeeded");

    expect(issue).toHaveBeenCalledTimes(2);
    expect(mocks.recordChatRunFailure.mock.calls[0]?.[1]).not.toHaveProperty("toolToken");
  });

  it("hides repository diagnostics if recording an outcome fails", async () => {
    const { service, streamChat } = fixture();

    // biome-ignore lint/correctness/useYield: A provider may fail before emitting its first event.
    streamChat.mockImplementationOnce(async function* () {
      throw new Error("private prompt");
    });
    mocks.recordChatRunFailure.mockRejectedValue(new Error("private SQL diagnostic"));

    await expect(service.process(payload, new AbortController().signal)).rejects.toThrow(
      "Could not record chat run outcome.",
    );
  });
});
