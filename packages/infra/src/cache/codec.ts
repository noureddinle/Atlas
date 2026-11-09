import { InfraError } from "../shared/errors.js";

/** Turns values into strings for a cache store and back. */
export interface Codec {
  encode(value: unknown): string;
  decode(text: string): unknown;
}

const BIGINT_TAG = "$bigint";
const DATE_TAG = "$date";

/**
 * JSON that round-trips `bigint` and `Date`, the two types our rows carry that
 * plain JSON loses (money in minor units as bigint, timestamps as Date).
 * Objects of exactly the shape `{"$bigint": "..."}` or `{"$date": "..."}` are
 * revived on decode, so do not cache user data with those exact keys.
 */
export const jsonCodec: Codec = {
  encode(value) {
    try {
      return JSON.stringify(value, function replacer(this: Record<string, unknown>, key, current) {
        const original = this[key];
        if (typeof original === "bigint") {
          return { [BIGINT_TAG]: original.toString() };
        }
        if (original instanceof Date) {
          if (Number.isNaN(original.getTime())) {
            throw new InfraError("codec_error", "Cannot encode an invalid Date");
          }
          return { [DATE_TAG]: original.toISOString() };
        }
        return current;
      });
    } catch (error) {
      if (error instanceof InfraError) {
        throw error;
      }
      throw new InfraError("codec_error", "Value cannot be encoded as JSON", { cause: error });
    }
  },
  decode(text) {
    try {
      return JSON.parse(text, (_key, value: unknown) => {
        if (value !== null && typeof value === "object" && !Array.isArray(value)) {
          const keys = Object.keys(value);
          if (keys.length === 1) {
            const tagged = value as Record<string, unknown>;
            if (keys[0] === BIGINT_TAG && typeof tagged[BIGINT_TAG] === "string") {
              return BigInt(tagged[BIGINT_TAG]);
            }
            if (keys[0] === DATE_TAG && typeof tagged[DATE_TAG] === "string") {
              return new Date(tagged[DATE_TAG]);
            }
          }
        }
        return value;
      });
    } catch (error) {
      throw new InfraError("codec_error", "Cached value is not valid JSON", { cause: error });
    }
  },
};
