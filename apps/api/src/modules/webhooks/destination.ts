import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { HttpsUrlSchema } from "@software/contract";
import { AppError } from "@software/shared";
import ipaddr from "ipaddr.js";

export type WebhookHostLookup = (
  hostname: string,
) => Promise<readonly { address: string; family: number }[]>;
const systemLookup: WebhookHostLookup = (hostname) =>
  lookup(hostname, { all: true, verbatim: true });

export function isPublicWebhookAddress(value: string): boolean {
  try {
    const address = ipaddr.parse(value);
    if (address instanceof ipaddr.IPv6) {
      if (address.zoneId !== undefined || !address.match(ipaddr.IPv6.parse("2000::"), 3))
        return false;
    }
    return address.range() === "unicast";
  } catch {
    return false;
  }
}

/** Registration check only. A sender must resolve again, pin the IP, and refuse redirects. */
export async function assertPublicWebhookDestination(
  value: string,
  resolver: WebhookHostLookup = systemLookup,
): Promise<void> {
  const parsed = HttpsUrlSchema.safeParse(value);
  if (!parsed.success)
    throw new AppError("validation_error", "A valid public HTTPS webhook URL is required.");
  const url = new URL(parsed.data);
  const host = url.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
  if (url.hash || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new AppError("validation_error", "Webhook URLs must target the public Internet.");
  }
  if (isIP(host)) {
    if (!isPublicWebhookAddress(host))
      throw new AppError("validation_error", "Webhook URLs must target the public Internet.");
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let addresses: Awaited<ReturnType<WebhookHostLookup>>;
  try {
    addresses = await Promise.race([
      resolver(host),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("DNS timeout")), 3000);
        timer.unref();
      }),
    ]);
  } catch {
    throw new AppError(
      "service_unavailable",
      "Webhook destination could not be validated. Retry later.",
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (addresses.length === 0 || addresses.some((entry) => !isPublicWebhookAddress(entry.address))) {
    throw new AppError(
      "validation_error",
      "Webhook URLs must resolve only to public Internet addresses.",
    );
  }
}
