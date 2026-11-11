import {
  type CreateCustomerBody,
  type CustomerDetails,
  CustomerParamsSchema,
} from "@software/contract";
import {
  type BlindIndexer,
  type EncryptOptions,
  type FieldEncryptor,
  normalizers,
} from "@software/crypto";
import type {
  CreateCustomerInput,
  CustomerPrivate,
  CustomerTarget,
  EncryptedCustomerContact,
} from "@software/db";
import { AppError } from "@software/shared";

type CustomerField = "name" | "email" | "phone";
type PlaintextFields = Pick<CreateCustomerBody, CustomerField>;
type EncryptedFields = Pick<
  CreateCustomerInput,
  "name_encrypted" | "email" | "phone"
>;
type DecryptedFields = Pick<CustomerDetails, CustomerField>;

export interface CustomerEncryptionOptions {
  encryptor: Pick<FieldEncryptor, "encrypt" | "decrypt">;
  indexer: Pick<BlindIndexer, "index">;
}

function normalizeTarget(input: CustomerTarget): CustomerTarget {
  const params = CustomerParamsSchema.parse({
    merchantId: input.merchant_id,
    mode: input.mode,
    customerId: input.customer_id,
  });

  return {
    merchant_id: params.merchantId.toLowerCase(),
    mode: params.mode,
    customer_id: params.customerId.toLowerCase(),
  };
}

function encryptionOptions(
  target: CustomerTarget,
  field: CustomerField,
): EncryptOptions {
  return {
    context: `customer_${field}`,
    aad: `customer:v1:${target.merchant_id}:${target.mode}:${target.customer_id}:${field}_encrypted`,
  };
}

export function createCustomerEncryption({
  encryptor,
  indexer,
}: CustomerEncryptionOptions) {
  async function encryptText(
    value: string,
    target: CustomerTarget,
    field: CustomerField,
  ): Promise<string> {
    const plaintext = Buffer.from(value, "utf8");

    try {
      return await encryptor.encrypt(
        plaintext,
        encryptionOptions(target, field),
      );
    } finally {
      plaintext.fill(0);
    }
  }

  async function decryptText(
    ciphertext: string | null,
    target: CustomerTarget,
    field: CustomerField,
  ): Promise<string | null> {
    if (ciphertext === null) return null;

    const plaintext = await encryptor.decrypt(
      ciphertext,
      encryptionOptions(target, field),
    );

    try {
      return plaintext.toString("utf8");
    } finally {
      plaintext.fill(0);
    }
  }

  async function encryptContact(
    value: string,
    target: CustomerTarget,
    field: "email" | "phone",
  ): Promise<EncryptedCustomerContact> {
    const canonical = field === "email" ? normalizers.email(value) : value;

    const blindIndex = indexer.index(
      canonical,
      `customer_${field}:${target.merchant_id}:${target.mode}`,
    );

    return {
      ciphertext: await encryptText(canonical, target, field),
      blind_index: blindIndex,
    };
  }

  async function encryptFields(
    input: CustomerTarget,
    body: PlaintextFields,
  ): Promise<EncryptedFields> {
    const target = normalizeTarget(input);

    try {
      const [name, email, phone] = await Promise.all([
        body.name == null
          ? body.name
          : encryptText(body.name, target, "name"),
        body.email == null
          ? body.email
          : encryptContact(body.email, target, "email"),
        body.phone == null
          ? body.phone
          : encryptContact(body.phone, target, "phone"),
      ]);

      return {
        ...(name === undefined ? {} : { name_encrypted: name }),
        ...(email === undefined ? {} : { email }),
        ...(phone === undefined ? {} : { phone }),
      };
    } catch {
      throw new AppError(
        "service_unavailable",
        "Customer data protection is unavailable.",
      );
    }
  }

  async function decryptFields(
    customer: CustomerPrivate,
  ): Promise<DecryptedFields> {
    const target = normalizeTarget({
      merchant_id: customer.merchant_id,
      mode: customer.mode,
      customer_id: customer.id,
    });

    try {
      const [name, email, phone] = await Promise.all([
        decryptText(customer.name_encrypted, target, "name"),
        decryptText(customer.email_encrypted, target, "email"),
        decryptText(customer.phone_encrypted, target, "phone"),
      ]);

      return { name, email, phone };
    } catch {
      throw new AppError(
        "service_unavailable",
        "Customer data protection is unavailable.",
      );
    }
  }

  return { encryptFields, decryptFields };
}

export type CustomerEncryption = ReturnType<typeof createCustomerEncryption>;