import {
  assertHttpsUrl,
  assertJsonObject,
  pageLimit,
} from "../shared/validation.js";
import type {
  ListProductsInput,
  ProductScope,
  ProductWriteFields,
} from "./types.js";

const UUID_PATTERN = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const CONTROL_PATTERN = /\p{Cc}/u;
const MAX_METADATA_BYTES = 16 * 1024;

export function normalizeProductUuid(value: string): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new RangeError("Product identifiers must be UUIDs");
  }

  return value.toLowerCase();
}

export function normalizeProductScope(input: ProductScope): ProductScope {
  if (input.mode !== "test" && input.mode !== "live") {
    throw new RangeError("Product mode must be test or live");
  }

  return {
    merchant_id: normalizeProductUuid(input.merchant_id),
    mode: input.mode,
  };
}

export function normalizeProductName(value: string): string {
  if (typeof value !== "string" || CONTROL_PATTERN.test(value)) {
    throw new RangeError(
      "Product name must contain 1-200 characters without controls",
    );
  }

  const name = value.trim();

  if (name.length === 0 || [...name].length > 200) {
    throw new RangeError(
      "Product name must contain 1-200 characters without controls",
    );
  }

  return name;
}

function normalizeProductImageUrl(value: string): string {
  if (
    typeof value !== "string" ||
    /\s/u.test(value) ||
    CONTROL_PATTERN.test(value) ||
    value.includes("\\")
  ) {
    throw new RangeError(
      "Product image must be an HTTPS URL without whitespace or controls",
    );
  }

  assertHttpsUrl(value, "Product image");

  const url = new URL(value).href;
  assertHttpsUrl(url, "Product image");

  return url;
}

export function normalizeProductWriteFields(
  input: ProductWriteFields,
): ProductWriteFields {
  const fields: ProductWriteFields = {};

  if (input.name !== undefined) {
    fields.name = normalizeProductName(input.name);
  }

  if (input.description !== undefined) {
    const value = input.description;

    if (
      value !== null &&
      (typeof value !== "string" ||
        value.length === 0 ||
        [...value].length > 4000 ||
        value.includes("\0"))
    ) {
      throw new RangeError(
        "Product description must contain 1-4000 characters without NUL",
      );
    }

    fields.description = value;
  }

  if (input.image_url !== undefined) {
    fields.image_url =
      input.image_url === null
        ? null
        : normalizeProductImageUrl(input.image_url);
  }

  if (input.metadata !== undefined) {
    assertJsonObject(
      input.metadata,
      "Product metadata",
      MAX_METADATA_BYTES,
    );

    fields.metadata = input.metadata;
  }

  return fields;
}

export function normalizeProductListInput(input: ListProductsInput) {
  const scope = normalizeProductScope(input);

  if (input.active !== undefined && typeof input.active !== "boolean") {
    throw new RangeError("Product active filter must be a boolean");
  }

  return {
    ...scope,
    limit: pageLimit(input.limit, "Products"),
    ...(input.active === undefined ? {} : { active: input.active }),
    ...(input.after_product_id === undefined
      ? {}
      : {
          after_product_id: normalizeProductUuid(input.after_product_id),
        }),
  };
}