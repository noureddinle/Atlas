import type { Config } from "@software/config";
import type { FieldEncryptor } from "@software/crypto";
import type { AuthTokenPurpose, DatabaseTransaction } from "@software/db";
import { createEmailPublisher, emailJob, JobQueue } from "@software/infra";

export interface AuthEmailScheduler {
  prepare(): Promise<void>;
  enqueue(
    trx: DatabaseTransaction,
    message: {
      email: string;
      purpose: AuthTokenPurpose;
      token: string;
      expiresAt: Date;
    },
  ): Promise<void>;
}
export function createAuthEmailScheduler(options: { config: Config; encryption: FieldEncryptor }) {
  const { config } = options;
  const publisher = createEmailPublisher({
    queue: new JobQueue({
      connectionString: config.DATABASE_URL,
      jobs: [emailJob],
      role: "producer",
    }),
    encryption: options.encryption,
  });
  return {
    async prepare(): Promise<void> {
      if (!config.EMAIL_FROM) throw new Error("EMAIL_FROM must be configured");
      const origin = new URL(config.WEB_ORIGIN);
      if (config.NODE_ENV === "production" && origin.protocol !== "https:")
        throw new Error("Auth links require HTTPS in production");
      await publisher.prepare();
    },
    async enqueue(
      trx: DatabaseTransaction,
      message: Parameters<AuthEmailScheduler["enqueue"]>[1],
    ): Promise<void> {
      if (!config.EMAIL_FROM) throw new Error("EMAIL_FROM must be configured");
      const verify = message.purpose === "email_verification";
      const link = new URL(
        verify ? "/auth/verify-email" : "/auth/reset-password",
        config.WEB_ORIGIN,
      );
      // Fragments stay out of HTTP request paths and referrer headers. The browser POSTs the token.
      link.hash = new URLSearchParams({ token: message.token }).toString();
      await publisher.enqueue(trx, {
        from: config.EMAIL_FROM,
        to: message.email,
        subject: verify
          ? "Software — vérifiez votre adresse e-mail"
          : "Software — réinitialisez votre mot de passe",
        text: `${verify ? "Confirmez votre adresse e-mail" : "Choisissez un nouveau mot de passe"} :\n\n${link.href}\n\nCe lien expire le ${message.expiresAt.toISOString()}. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.`,
        expiresAt: message.expiresAt.toISOString(),
      });
    },
    close: publisher.close,
  };
}
