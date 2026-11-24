import { expect, it } from "vitest";
import {
  apiContracts,
  featureContracts,
  StorageFileSchema,
  storageContract,
} from "../../src/index.js";

it("exports storage from the package root and includes each operation once in both catalogues", () => {
  expect(typeof StorageFileSchema.parse).toBe("function");
  expect(featureContracts.storage).toBe(storageContract);
  for (const route of Object.values(storageContract)) {
    expect(apiContracts.filter((entry) => entry === route)).toHaveLength(1);
    expect(
      apiContracts.filter((entry) => entry.method === route.method && entry.url === route.url),
    ).toEqual([route]);
  }
});
