import type { QueryKey } from "@tanstack/react-query";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export const assistantKeys = {
  jobs: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "assistant", "jobs"],
  job: (scope: MerchantModeScope, assistantJobId: string): QueryKey => [
    ...assistantKeys.jobs(scope),
    assistantJobId,
  ],
};
