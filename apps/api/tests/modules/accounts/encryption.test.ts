import { FieldEncryptor, LocalKeyProvider } from "@software/crypto";
import { expect, it } from "vitest";
import { accountRibEncryptionOptions } from "../../../src/modules/accounts/encryption.js";

it("decrypts existing RIB ciphertext with the renamed account target and rejects another owner", async () => {
  const merchant = "10101010-1010-4010-8010-101010101010";
  const account = "20202020-2020-4020-8020-202020202020";
  const field = new FieldEncryptor({
    keyProvider: new LocalKeyProvider({
      keys: { test: Buffer.alloc(32, 7) },
      currentKeyId: "test",
    }),
    dataKeyCache: false,
  });
  try {
    const ciphertext = await field.encrypt("synthetic-private-rib", {
      context: "rib",
      aad: `bank_account:${merchant}:${account}`,
    });
    const target = { merchant_id: merchant.toUpperCase(), account_id: account.toUpperCase() };
    await expect(
      field.decryptString(ciphertext, accountRibEncryptionOptions(target)),
    ).resolves.toBe("synthetic-private-rib");
    await expect(
      field.decryptString(
        ciphertext,
        accountRibEncryptionOptions({ ...target, account_id: merchant }),
      ),
    ).rejects.toHaveProperty("code", "DECRYPTION_FAILED");
  } finally {
    field.clearCache();
  }
});
