import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { buildContractOpenApi } from "../openapi/contracts.js";

const document = await buildContractOpenApi();
const destination = resolve(process.argv[2] ?? "openapi.contracts.json");
await mkdir(dirname(destination), { recursive: true });
await writeFile(destination, `${JSON.stringify(document, null, 2)}\n`, "utf8");
