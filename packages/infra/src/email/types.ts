import type { EmailMessage } from "@atlas/contract";

/** Runtime ports; serialized email data is defined in @atlas/contract. */
export interface EmailTransport {
  send(
    message: EmailMessage,
    options: { idempotencyKey: string; signal?: AbortSignal },
  ): Promise<string>;
}
export interface EmailEncryption {
  encrypt(value: Buffer, options: { context: string; aad: string }): Promise<string>;
  decrypt(value: string, options: { context: string; aad: string }): Promise<Buffer>;
}
