import { randomUUID } from "node:crypto";
import { createDatabase, queueDocumentIndex, withTransaction } from "@atlas/db";
import { type DocumentsClient, noopLogger } from "@atlas/infra";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createDocumentIndexHandler } from "../../../src/modules/documents/index.js";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("document indexing with PostgreSQL", () => {
  const db = createDatabase({ DATABASE_URL: databaseUrl ?? "" });
  afterAll(() => db.destroy());

  it("stores 17 vectors on their matching chunks across two batches", async () => {
    const [merchantId, userId, fileId] = [randomUUID(), randomUUID(), randomUUID()];
    const target = { merchant_id: merchantId, file_id: fileId };
    const pdf = Buffer.from("synthetic PDF fixture");
    const key = `documents/${merchantId}/${fileId}.pdf`;
    const etag = "fixture-etag";
    const model = "atlas-bge-m3-5617a9f";
    const chunks = Array.from({ length: 17 }, (_, i) => ({
      page: 1,
      start: i * 3,
      end: i * 3 + 2,
      text: String(i).padStart(2, "0"),
    }));
    const vectorFor = (text: string) =>
      Array.from({ length: 1024 }, (_, i) => Number(i === Number(text)));

    const embedTexts = vi.fn<DocumentsClient["embedTexts"]>(async ({ texts }) => ({
      model,
      dimensions: 1024,
      vectors: texts.map(vectorFor),
    }));

    try {
      await withTransaction(db, async (trx) => {
        await trx
          .insertInto("merchants")
          .values({
            id: merchantId,
            type: "auto_entrepreneur",
            status: "draft",
            legal_name: "Fixture",
            display_name: "Fixture",
          })
          .execute();
        await trx
          .insertInto("users")
          .values({
            id: userId,
            email: `${userId}@fixture.invalid`,
            password_hash: "unused",
            full_name: "Fixture",
          })
          .execute();
        await trx
          .insertInto("storage_files")
          .values({
            id: fileId,
            merchant_id: merchantId,
            created_by_user_id: userId,
            purpose: "document",
            object_key: key,
            filename: "fixture.pdf",
            content_type: "application/pdf",
            size_bytes: BigInt(pdf.byteLength),
            status: "ready",
            etag,
          })
          .execute();
        expect(await queueDocumentIndex(trx, target)).toBe(true);
      });

      const handle = createDocumentIndexHandler({
        db,
        storage: {
          async get() {
            return {
              key,
              contentType: "application/pdf",
              sizeBytes: pdf.byteLength,
              etag,
              body: (async function* () {
                yield pdf;
              })(),
            };
          },
        },
        intelligence: {
          async readPdfIndexChunks() {
            return { pageCount: 1, chunks };
          },
          embedTexts,
        },
        embeddingModel: model,
      });

      const payload = { version: 1, merchantId, fileId } as const;
      const context = {
        id: randomUUID(),
        attempt: 0,
        signal: new AbortController().signal,
        logger: noopLogger,
      };
      await handle(payload, context);
      await handle(payload, context);

      expect(embedTexts.mock.calls.map(([request]) => request.texts.length)).toEqual([16, 1]);
      const index = await db
        .selectFrom("document_indexes")
        .select("status")
        .where("file_id", "=", fileId)
        .executeTakeFirstOrThrow();
      expect(index.status).toBe("ready");

      const rows = await db
        .selectFrom("document_chunks")
        .select(["content", "embedding", "embedding_model"])
        .where("file_id", "=", fileId)
        .orderBy("start_offset")
        .execute();
      expect(rows).toEqual(
        chunks.map(({ text }) => ({
          content: text,
          embedding: JSON.stringify(vectorFor(text)),
          embedding_model: model,
        })),
      );
    } finally {
      await db.deleteFrom("storage_files").where("id", "=", fileId).execute();
      await db.deleteFrom("merchants").where("id", "=", merchantId).execute();
      await db.deleteFrom("users").where("id", "=", userId).execute();
    }
  });
});
