import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { stopCloudSqlProxy } from "./cloud-sql-proxy.js";

let migration: ChildProcess | undefined;
let interrupted = false;

function interrupt(signal: NodeJS.Signals): void {
  interrupted = true;
  migration?.kill(signal);
}

const onSigterm = () => interrupt("SIGTERM");
const onSigint = () => interrupt("SIGINT");
process.once("SIGTERM", onSigterm);
process.once("SIGINT", onSigint);

try {
  migration = spawn(
    process.execPath,
    [fileURLToPath(new URL("./migrate.js", import.meta.url)), "up"],
    { stdio: "inherit" },
  );
  const [code] = (await once(migration, "exit")) as [number | null, NodeJS.Signals | null];
  process.exitCode = code ?? 1;
} catch {
  // Database failures can contain credentials or row contents; keep logs technical.
  console.error("Unable to complete the migration command.");
  process.exitCode = 1;
} finally {
  try {
    await stopCloudSqlProxy();
  } catch {
    console.error("Unable to stop the Cloud SQL proxy; the migration job must be reviewed.");
    process.exitCode = 1;
  }
  if (interrupted) process.exitCode = 1;
  process.removeListener("SIGTERM", onSigterm);
  process.removeListener("SIGINT", onSigint);
}
