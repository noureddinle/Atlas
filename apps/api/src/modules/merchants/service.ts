import {
  createMerchantOnboardingReadService,
  type MerchantOnboardingReadServiceOptions,
} from "./onboarding/reads.js";
import { createMerchantsReadService } from "./reads.js";
import { createMerchantsWriteService } from "./writes.js";

export type MerchantsServiceOptions = MerchantOnboardingReadServiceOptions;

export function createMerchantsService(options: MerchantsServiceOptions) {
  const { db } = options;
  const reads = createMerchantsReadService({ db });
  const writes = createMerchantsWriteService({ db });
  const onboarding = createMerchantOnboardingReadService(options);

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    getOnboarding: onboarding.getOnboarding,
    updateProfile: writes.updateProfile,
    updateDraft: writes.updateDraft,
    getTaxSettings: reads.getTaxSettings,
    updateTaxSettings: writes.updateTaxSettings,
  };
}

export type MerchantsService = ReturnType<typeof createMerchantsService>;
