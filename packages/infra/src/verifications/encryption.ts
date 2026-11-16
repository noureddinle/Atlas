import type { VerificationCaseKind, VerificationProviderEnvironment } from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";

export interface VerificationLinkBinding {
  id: string;
  merchant_id: string;
  kind: VerificationCaseKind;
  provider_code: string;
  provider_environment: VerificationProviderEnvironment;
  subject_user_id: string | null;
}
export function createVerificationLinkEncryption(
  encryptor: Pick<FieldEncryptor, "encrypt" | "decrypt">,
) {
  function options(c: VerificationLinkBinding) {
    return {
      context: "verification_link",
      aad: JSON.stringify([
        "v1",
        c.id,
        c.merchant_id,
        c.kind,
        c.provider_code,
        c.provider_environment,
        c.subject_user_id,
      ]),
    };
  }
  return {
    async encrypt(c: VerificationLinkBinding, url: string) {
      const text = Buffer.from(url, "utf8");
      try {
        return await encryptor.encrypt(text, options(c));
      } finally {
        text.fill(0);
      }
    },
    async decrypt(c: VerificationLinkBinding, ciphertext: string) {
      const text = await encryptor.decrypt(ciphertext, options(c));
      try {
        const url = new URL(text.toString("utf8"));
        if (url.protocol !== "https:") throw new Error("Invalid hosted link");
        return url.href;
      } finally {
        text.fill(0);
      }
    },
  };
}
