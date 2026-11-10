import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { HttpsUrlSchema } from "@software/contract";
import ipaddr from "ipaddr.js";
import { InfraError } from "../shared/errors.js";
import type {
  PublicHostLookup,
  PublicHttpsDestination,
} from "./types.js";

const systemLookup: PublicHostLookup = (hostname) =>
  lookup(hostname, { all: true, verbatim: true });

function rejectDestination(): never {
  throw new InfraError(
    "invalid_argument",
    "A public HTTPS destination is required.",
  );
}

function isPublicAddress(value: string): boolean {
  try {
    const address = ipaddr.parse(value);

    if (address instanceof ipaddr.IPv6) {
      if (
        address.zoneId !== undefined ||
        !address.match(ipaddr.IPv6.parse("2000::"), 3)
      ) {
        return false;
      }
    }

    return address.range() === "unicast";
  } catch {
    return false;
  }
}

async function resolveAddresses(
  hostname: string,
  resolver: PublicHostLookup,
): ReturnType<PublicHostLookup> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      resolver(hostname),

      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("DNS timeout")),
          3_000,
        );
        timer.unref();
      }),
    ]);
  } catch {
    throw new InfraError(
      "backend_unavailable",
      "Destination DNS resolution is unavailable.",
    );
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Resolve on every delivery attempt, then connect to the returned IP. */
export async function resolvePublicHttpsDestination(
  value: string,
  resolver: PublicHostLookup = systemLookup,
): Promise<PublicHttpsDestination> {
  const parsed = HttpsUrlSchema.safeParse(value);

  if (!parsed.success) rejectDestination();

  const url = new URL(parsed.data);
  const hostname = url.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();

  if (
    url.hash ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local")
  ) {
    rejectDestination();
  }

  const literalFamily = isIP(hostname);

  const addresses = literalFamily
    ? [{ address: hostname, family: literalFamily }]
    : await resolveAddresses(hostname, resolver);

  const address = addresses[0]?.address;

  if (
    !address ||
    addresses.some((entry) => !isPublicAddress(entry.address))
  ) {
    rejectDestination();
  }

  const family = isIP(address);

  if (family !== 4 && family !== 6) rejectDestination();

  return { url, address, family };
}