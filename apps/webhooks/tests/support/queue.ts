import { JobQueue } from "@atlas/infra";
import { vi } from "vitest";

/** Stands in for pg-boss in tests that build the whole app. Restore with vi.restoreAllMocks(). */
export function stubJobQueue() {
  return {
    start: vi.spyOn(JobQueue.prototype, "start").mockResolvedValue(),
    stop: vi.spyOn(JobQueue.prototype, "stop").mockResolvedValue(),
    work: vi.spyOn(JobQueue.prototype, "work").mockResolvedValue("worker"),
    schedule: vi.spyOn(JobQueue.prototype, "schedule").mockResolvedValue(),
    send: vi.spyOn(JobQueue.prototype, "send").mockResolvedValue("job"),
  };
}
