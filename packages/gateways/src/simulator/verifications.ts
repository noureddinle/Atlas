import type { AccountVerificationMethod } from "../verifications/types.js";
import { bindReference, SIMULATOR_PROVIDER_CODE, simulatorReference } from "./references.js";

interface SimulatorVerificationInstruction {
  merchantId: string;
  recipientId: string;
  verificationId: string;
  paymentProviderId: number;
  method: AccountVerificationMethod;
  idempotencyKey: string;
  providerReference: string | null;
}

type SimulatorVerificationResult = Pick<
  SimulatorVerificationInstruction,
  "merchantId" | "recipientId" | "verificationId" | "paymentProviderId"
> & { providerReference: string; status: "verified" };

/** Informational ownership checks; a result never activates a recipient. */
export function createSimulatorAccountVerifications() {
  async function verify(
    input: SimulatorVerificationInstruction,
    signal?: AbortSignal,
  ): Promise<SimulatorVerificationResult> {
    signal?.throwIfAborted();
    const reference = bindReference(
      "verification",
      input.providerReference,
      simulatorReference("verification", [
        input.merchantId,
        input.recipientId,
        input.verificationId,
        input.paymentProviderId,
        input.method,
        input.idempotencyKey,
      ]),
    );

    return {
      merchantId: input.merchantId,
      recipientId: input.recipientId,
      verificationId: input.verificationId,
      paymentProviderId: input.paymentProviderId,
      providerReference: reference,
      status: "verified",
    };
  }

  return {
    paymentProviderCode: SIMULATOR_PROVIDER_CODE,
    supportedMethods: ["name_check"] as const satisfies readonly AccountVerificationMethod[],
    submitVerification: verify,
    recoverVerification: verify,
  };
}
