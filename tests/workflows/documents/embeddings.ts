import { DOCUMENT_EMBEDDING_DIMENSIONS } from "@atlas/contract";
import Fastify from "fastify";

export const embeddingModel = "atlas-test-embeddings";

const axes = new Map([
  ["Office supplies", 0],
  ["INV-42 payable on 15 December", 1],
  ["When is payment due?", 1],
]);

type EmbeddingRequest = {
  model: string;
  input: string[];
  encoding_format: string;
};

export function createEmbeddingServer() {
  const server = Fastify();

  server.post<{ Body: EmbeddingRequest }>("/v1/embeddings", async ({ body }, reply) => {
    if (body.model !== embeddingModel || body.encoding_format !== "float") {
      return reply.code(400).send({ error: "Unexpected embedding request" });
    }

    const data = body.input.map((text, index) => {
      const axis = axes.get(text);
      if (axis === undefined) throw new Error("Unexpected embedding input");

      const embedding = Array<number>(DOCUMENT_EMBEDDING_DIMENSIONS).fill(0);
      embedding[axis] = 1;

      return { object: "embedding", index, embedding };
    });

    return { object: "list", model: embeddingModel, data };
  });

  return server;
}
