import type { StoredAssistantJob } from "@software/db";
import { AppError } from "@software/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAssistantService } from "../../../src/modules/assistant/index.js";

const mocks = vi.hoisted(() => ({
  claimAssistantJob: vi.fn(),
  completeAssistantJob: vi.fn(),
  recordAssistantJobFailure: vi.fn(),
  findUserById: vi.fn(),
  findActiveUserSessionById: vi.fn(),
  findMerchantForUser: vi.fn(),
}));
vi.mock("@software/db", async (original) => ({
  ...(await original<typeof import("@software/db")>()),
  ...mocks,
}));

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const payload = { version: 1 as const, merchantId: id, mode: "test" as const, assistantJobId: id };
const job = {
  id,
  merchant_id: id,
  mode: "test",
  user_id: id,
  session_id: id,
  request_encrypted: "synthetic-cipher",
  lease_token: id,
} as StoredAssistantJob;
const result = { reply: "Synthetic answer", citations: [], actions: [] };

function fixture() {
  const chat = vi.fn(async () => result);
  const issue = vi.fn(() => "fresh-synthetic-grant");
  const encryptResult = vi.fn(async () => "encrypted-result");
  const service = createAssistantService({
    db: {} as Parameters<typeof createAssistantService>[0]["db"],
    client: { chat },
    grants: { issue },
    encryption: {
      encryptRequest: vi.fn(),
      decryptRequest: vi.fn(async () => ({ message: "Private request" })),
      encryptResult,
      decryptResult: vi.fn(),
    },
  });
  return { service, chat, issue, encryptResult };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.claimAssistantJob.mockResolvedValue(job);
  mocks.completeAssistantJob.mockResolvedValue(true);
  mocks.recordAssistantJobFailure.mockResolvedValue("queued");
  mocks.findUserById.mockResolvedValue({ disabled_at: null, email_verified_at: new Date() });
  mocks.findActiveUserSessionById.mockResolvedValue({ id });
  mocks.findMerchantForUser.mockResolvedValue({ membership_role: "owner" });
});

describe("assistant worker cancellation and fencing", () => {
  it("does not claim work after shutdown is requested", async () => {
    const { service } = fixture();
    const controller = new AbortController();
    controller.abort();
    await expect(service.process(payload, controller.signal)).rejects.toThrow();
    expect(mocks.claimAssistantJob).not.toHaveBeenCalled();
  });
  it("returns interrupted inference to the queue without publishing its result", async () => {
    const { service, chat, encryptResult } = fixture();
    const controller = new AbortController();
    chat.mockImplementationOnce(async () => {
      controller.abort();
      return result;
    });
    await expect(service.process(payload, controller.signal)).rejects.toThrow("will be retried");
    expect(mocks.recordAssistantJobFailure).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ retry: true }),
    );
    expect(encryptResult).not.toHaveBeenCalled();
    expect(mocks.completeAssistantJob).not.toHaveBeenCalled();
  });
  it("ignores a successful result after another attempt owns the lease", async () => {
    const { service } = fixture();
    mocks.completeAssistantJob.mockResolvedValue(false);
    await expect(service.process(payload, new AbortController().signal)).resolves.toBe("skipped");
    expect(mocks.recordAssistantJobFailure).not.toHaveBeenCalled();
  });
  it("does not retry an attempt whose lease was lost while inference failed", async () => {
    const { service, chat } = fixture();
    chat.mockRejectedValue(new AppError("service_unavailable", "Synthetic outage"));
    mocks.recordAssistantJobFailure.mockResolvedValue(undefined);
    await expect(service.process(payload, new AbortController().signal)).resolves.toBe("skipped");
  });
  it("uses a fresh grant for each retry without persisting tokens", async () => {
    const { service, chat, issue } = fixture();
    chat.mockRejectedValueOnce(new AppError("service_unavailable", "Synthetic outage"));
    await expect(service.process(payload, new AbortController().signal)).rejects.toThrow(
      "will be retried",
    );
    await expect(service.process(payload, new AbortController().signal)).resolves.toBe("succeeded");
    expect(issue).toHaveBeenCalledTimes(2);
    expect(mocks.recordAssistantJobFailure.mock.calls[0]?.[1]).not.toHaveProperty("toolToken");
  });
  it("hides repository diagnostics if recording an outcome fails", async () => {
    const { service, chat } = fixture();
    chat.mockRejectedValue(new Error("private prompt"));
    mocks.recordAssistantJobFailure.mockRejectedValue(new Error("private SQL diagnostic"));
    await expect(service.process(payload, new AbortController().signal)).rejects.toThrow(
      "Could not record assistant job outcome.",
    );
  });
});
