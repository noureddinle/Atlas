import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function applySqlFiles(db: Kysely<unknown>, files: readonly string[]): Promise<void> {
  const sources = await Promise.all(
    files.map((file) => readFile(new URL(`../../sql/${file}`, import.meta.url), "utf8")),
  );

  await sql.raw(sources.join("\n\n")).execute(db);
}
