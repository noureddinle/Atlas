import { spawn } from "node:child_process";
import { getDatabaseConfig } from "@atlas/config";

getDatabaseConfig();
const child = spawn(
  "pnpm",
  [
    "exec",
    "kysely-codegen",
    "--dialect",
    "postgres",
    "--default-schema",
    "public",
    "--include-pattern",
    "public.*",
    "--exclude-pattern",
    "kysely_*",
    "--out-file",
    "src/generated/db.ts",
    "--type-mapping",
    '{"int8":"bigint", "vector": "string","xid8":"string"}',
  ],
  { stdio: "inherit", env: process.env },
);
child.on("error", () => {
  console.error("Unable to start kysely-codegen");
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
