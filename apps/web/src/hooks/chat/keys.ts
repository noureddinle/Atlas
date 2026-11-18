import type { QueryKey } from "@tanstack/react-query";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope";

export const chatKeys = {
  runs: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "chat", "runs"],
  run: (scope: MerchantModeScope, chatRunId: string): QueryKey => [
    ...chatKeys.runs(scope),
    chatRunId,
  ],
};
