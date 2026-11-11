import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // Integration files talk to one Postgres and one Redis; run files one at a time.
    fileParallelism: false,
  },
});
