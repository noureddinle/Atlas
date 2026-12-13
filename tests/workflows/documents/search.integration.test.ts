import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { getConfig } from "@atlas/config";
import { CreateStorageFileResponseSchema, storageContract } from "@atlas/contract";
import { createSecretToken } from "@atlas/crypto";
import { createDatabase, type DatabaseClient, searchDocumentChunks } from "@atlas/db";
import {
  createChatGrants,
  noopLogger,
  type ObjectStorage,
  type StoredObjectMetadata,
} from "@atlas/infra";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { expect, it, onTestFinished, vi } from "vitest";
import { buildApp } from "../../../apps/api/src/app/index.js";
import { createWorkerApp } from "../../../apps/worker/src/app.js";
import { migrationProvider } from "../../../packages/db/src/migrations/provider.js";
import { embeddingModel } from "./embeddings.js";
import { startDocumentsService } from "./service.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL ?? "";

function createStorage(): ObjectStorage {
  let file: { metadata: StoredObjectMetadata; body: Uint8Array } | undefined;

  return {
    async signUpload({ key, contentType, expiresInSeconds }) {
      return {
        url: `https://storage.invalid/${key}`,
        method: "PUT",
        headers: { "Content-Type": contentType, "If-None-Match": "*" },
        expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
      };
    },
    async put({ key, contentType, body }) {
      const metadata = { key, contentType, sizeBytes: body.byteLength, etag: "invoice-etag" };
      file = { metadata, body };
      return metadata;
    },
    async head({ key }) {
      return file?.metadata.key === key ? file.metadata : null;
    },
    async get({ key }) {
      if (file?.metadata.key !== key) return null;
      return { ...file.metadata, body: Readable.from([file.body]) };
    },
    delete: vi.fn(),
    signDownload: vi.fn(),
    close: vi.fn(),
  };
}

async function seedOwner(db: DatabaseClient) {
  const merchantId = randomUUID();
  const userId = randomUUID();
  const sessionId = randomUUID();
  const session = createSecretToken("session");

  await db
    .insertInto("merchants")
    .values({
      id: merchantId,
      type: "auto_entrepreneur",
      status: "approved",
      legal_name: "Fixture",
      display_name: "Fixture",
      ae_number: `AE-${merchantId}`,
    })
    .execute();
  await db
    .insertInto("users")
    .values({
      id: userId,
      email: "owner@fixture.invalid",
      full_name: "Owner",
      password_hash: "unused",
      email_verified_at: new Date(),
    })
    .execute();
  await db
    .insertInto("merchant_members")
    .values({ merchant_id: merchantId, user_id: userId, role: "owner" })
    .execute();
  await db
    .insertInto("auth_sessions")
    .values({
      id: sessionId,
      user_id: userId,
      token_hash: Buffer.from(session.hash, "hex"),
      idle_expires_at: new Date(Date.now() + 3_600_000),
      expires_at: new Date(Date.now() + 7_200_000),
    })
    .execute();

  return { scope: { merchantId, userId, sessionId }, token: session.token };
}

it.skipIf(!adminUrl)(
  "indexes an uploaded PDF and ranks the invoice first without a keyword match",
  { timeout: 60_000 },
  async () => {
    const admin = createDatabase({ DATABASE_URL: adminUrl });
    onTestFinished(() => admin.destroy());
    const name = `documents_${randomUUID().replaceAll("-", "")}`;
    await sql`CREATE DATABASE ${sql.id(name)} TEMPLATE template0`.execute(admin);
    onTestFinished(async () => {
      await sql`DROP DATABASE ${sql.id(name)}`.execute(admin);
    });

    const url = new URL(adminUrl);
    url.pathname = `/${name}`;
    const db = createDatabase({ DATABASE_URL: url.href });
    onTestFinished(() => db.destroy());
    const { error } = await new Migrator({ db, provider: migrationProvider }).migrateToLatest();
    if (error) throw error;

    const documents = await startDocumentsService();
    onTestFinished(documents.close);
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    vi.stubEnv("EVENT_BUS_TOPIC", undefined);
    vi.stubEnv("INTELLIGENCE_SERVICE_URL", documents.baseUrl);
    vi.stubEnv("INTELLIGENCE_SERVICE_SECRET", documents.internalSecret);
    vi.stubEnv("INTELLIGENCE_EMBEDDING_MODEL", embeddingModel);

    const config = getConfig({
      DATABASE_URL: url.href,
      AI_SERVICE_URL: "http://127.0.0.1:9",
      AI_SERVICE_SECRET: "synthetic-chat-internal-secret-value",
      CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
      BLIND_INDEX_KEY: "d".repeat(64),
      ENCRYPTION_KEY: "a".repeat(64),
      CRYPTO_KEY_PROVIDER: "local",
      API_KEY_PEPPER: "b".repeat(64),
      WEB_ORIGIN: "http://localhost:5173",
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
    });
    const storage = createStorage();
    const app = await buildApp({
      config,
      db,
      storage,
      logger: false,
      checkoutConfig: {
        CHECKOUT_PUBLIC_BASE_URL: "https://checkout.example.invalid/c/",
        API_PUBLIC_ORIGIN: "https://api.example.invalid",
      },
      paymentLinksConfig: { PAYMENT_LINK_PUBLIC_BASE_URL: "https://pay.example.invalid/l/" },
    });
    onTestFinished(() => app.close());

    const { scope, token } = await seedOwner(db);
    const { merchantId } = scope;
    const headers = () => ({ authorization: `Bearer ${token}`, "idempotency-key": randomUUID() });
    const pdf = await readFile(new URL("./invoice.pdf", import.meta.url));
    const created = await app.inject({
      method: storageContract.create.method,
      url: storageContract.create.url.replace(":merchantId", merchantId),
      headers: headers(),
      payload: {
        purpose: "document",
        filename: "invoice.pdf",
        contentType: "application/pdf",
        sizeBytes: pdf.length,
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    const { file, upload } = CreateStorageFileResponseSchema.parse(created.json());
    await storage.put({
      key: new URL(upload.url).pathname.slice(1),
      contentType: upload.headers["Content-Type"],
      body: pdf,
    });

    const completed = await app.inject({
      method: storageContract.complete.method,
      url: storageContract.complete.url
        .replace(":merchantId", merchantId)
        .replace(":fileId", file.id),
      headers: headers(),
      payload: {},
    });
    expect(completed.statusCode, completed.body).toBe(200);

    const index = () =>
      db
        .selectFrom("document_indexes")
        .select(["status", "page_count", "failure_code"])
        .where("merchant_id", "=", merchantId)
        .where("file_id", "=", file.id)
        .executeTakeFirstOrThrow();
    expect((await index()).status).toBe("queued");

    const worker = createWorkerApp({
      config,
      storage,
      logger: noopLogger,
      emailTransport: { send: async () => randomUUID() },
    });
    onTestFinished(() => worker.stop());
    await worker.start();
    await expect.poll(index, { timeout: 20_000 }).toMatchObject({
      status: "ready",
      page_count: 2,
      failure_code: null,
    });

    const query = "When is payment due?";
    expect(await searchDocumentChunks(db, { merchant_id: merchantId, query })).toEqual([]);
    const grants = createChatGrants(Buffer.from(config.CHAT_TOOL_SIGNING_KEY, "hex"));
    const search = await app.inject({
      method: "POST",
      url: "/internal/chat/tools",
      headers: { authorization: `Bearer ${grants.issue(scope, "chat")}` },
      payload: { name: "search_documents", arguments: { query } },
    });
    expect(search.statusCode, search.body).toBe(200);
    expect(search.json().result.items).toMatchObject([
      { fileId: file.id, filename: "invoice.pdf", page: 2, text: "INV-42 payable on 15 December" },
      { fileId: file.id, filename: "invoice.pdf", page: 1, text: "Office supplies" },
    ]);
  },
);
