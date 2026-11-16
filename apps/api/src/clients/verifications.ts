import { getVerificationConfig, type VerificationConfig } from "@software/config";
import {
  createMockVerificationProvider,
  createVoveProvider,
  type VerificationProvider,
} from "@software/gateways";

export function createConfiguredVerificationProvider(
  c: VerificationConfig = getVerificationConfig(),
): VerificationProvider | undefined {
  if (c.VERIFICATION_PROVIDER === "disabled") return undefined;
  if (c.VERIFICATION_PROVIDER === "mock") return createMockVerificationProvider().provider;
  return createVoveProvider({
    apiKey: c.VOVE_API_KEY ?? "",
    publicKey: c.VOVE_PUBLIC_KEY ?? "",
    webhookSecret: c.VOVE_WEBHOOK_SECRET ?? "",
    apiUrl: c.VOVE_API_URL,
    webUrl: c.VOVE_WEB_URL,
    environment: c.providerEnvironment,
    ...(c.VOVE_KYB_FLOW_ID ? { kybFlowId: c.VOVE_KYB_FLOW_ID } : {}),
    ...(c.VOVE_KYC_FLOW_ID ? { kycFlowId: c.VOVE_KYC_FLOW_ID } : {}),
  });
}
