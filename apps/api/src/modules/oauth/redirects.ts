const LOOPBACK_PORT = /^(http:\/\/(?:127\.0\.0\.1|\[::1\]|localhost)):\d{1,5}/;

/** Desktop clients listen on a random local port, so only there the port may differ. */
export function isRegisteredRedirect(registered: readonly string[], requested: string): boolean {
  const withoutPort = (uri: string) => uri.replace(LOOPBACK_PORT, "$1");

  return registered.some((uri) => withoutPort(uri) === withoutPort(requested));
}

/** Adds the answer to the client's address and keeps any query it already has. */
export function buildRedirectUrl(
  redirectUri: string,
  answer: Record<string, string | undefined>,
): string {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries(answer)) {
    if (value !== undefined) url.searchParams.set(name, value);
  }
  return url.href;
}
