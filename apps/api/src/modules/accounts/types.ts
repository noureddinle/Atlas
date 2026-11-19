import type { FieldEncryptor } from "@atlas/crypto";
import type { DatabaseClient } from "@atlas/db";

export interface AccountsServiceOptions {
  db: DatabaseClient;
  encryptor: Pick<FieldEncryptor, "encrypt">;
}
