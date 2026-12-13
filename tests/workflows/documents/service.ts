import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { createEmbeddingServer, embeddingModel } from "./embeddings.js";

export async function startDocumentsService() {
  const internalSecret = randomBytes(32).toString("hex");
  const embeddings = createEmbeddingServer();
  const origin = await embeddings.listen({ host: "127.0.0.1", port: 0 });

  const child = spawn(
    ".venv/bin/python",
    ["-m", "uvicorn", "src.app:create_app", "--factory", "--host", "127.0.0.1", "--port", "0"],
    {
      cwd: new URL("../../../apps/documents/", import.meta.url),
      stdio: ["ignore", "ignore", "pipe"],
      env: {
        PATH: process.env.PATH,
        INTELLIGENCE_SERVICE_SECRET: internalSecret,
        INTELLIGENCE_EMBEDDING_BASE_URL: `${origin}/v1`,
        INTELLIGENCE_EMBEDDING_MODEL: embeddingModel,
        VLLM_BASE_URL: `${origin}/v1`,
        VLLM_MODEL: "unused",
      },
    },
  );

  const closed = new Promise<void>((resolve) => child.once("close", () => resolve()));

  async function close() {
    child.kill("SIGTERM");
    const force = setTimeout(() => child.kill("SIGKILL"), 3_000);
    await closed;
    clearTimeout(force);
    await embeddings.close();
  }

  try {
    const baseUrl = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Documents startup timed out")), 15_000);

      child.once("error", reject);

      child.once("close", (code) => {
        clearTimeout(timer);
        reject(new Error(`Documents exited during startup (${code})`));
      });

      createInterface({ input: child.stderr }).on("line", (line) => {
        const url = line.match(/Uvicorn running on (http:\/\/127\.0\.0\.1:\d+)/)?.[1];

        if (url) {
          clearTimeout(timer);
          resolve(url);
        }
      });
    });

    return { baseUrl, internalSecret, close };
  } catch (error) {
    await close();
    throw error;
  }
}
