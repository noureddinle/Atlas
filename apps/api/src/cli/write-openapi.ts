import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { getConfig } from "@software/config/env";
import { buildApp } from "../app.js";

// Schema export must not depend on deployment secrets, a live database, or .env.
const config = getConfig({
  DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1:1/software_schema",
  AI_SERVICE_URL: "http://localhost:8000",
  AI_SERVICE_SECRET: "synthetic-schema-export-secret",
  ENCRYPTION_KEY: "0".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
});
const app = await buildApp({ config, logger: false });
try {
  const destination = resolve(process.argv[2] ?? "openapi.json");
  const document = app.swagger();
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, `${JSON.stringify(document, null, 2)}\n`, "utf8");
} finally {
  await app.close();
}
