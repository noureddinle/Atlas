import type { FieldEncryptor } from "@software/crypto";
import type { DatabaseClient } from "@software/db";

export interface AccountsServiceOptions {
  db: DatabaseClient;
  encryptor: Pick<FieldEncryptor, "encrypt">;
}