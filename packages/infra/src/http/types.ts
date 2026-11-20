export type PublicHostLookup = (
  hostname: string,
) => Promise<readonly { address: string; family: number }[]>;

export interface PublicHttpsDestination {
  url: URL;
  address: string;
  family: 4 | 6;
}

export interface PublicJsonPostInput {
  url: string;
  body: Uint8Array;
  headers?: Readonly<Record<string, string>>;
  signal?: AbortSignal;
}

export interface PublicHttpsResponse {
  statusCode: number;
  durationMs: number;
  retryAfter?: string;
}

export interface PublicHttpsSender {
  postJson(input: PublicJsonPostInput): Promise<PublicHttpsResponse>;
}

export interface PublicHttpsSenderOptions {
  /** HTTPS request deadline; DNS has its separate three-second limit. */
  timeoutMs?: number;
  lookupHost?: PublicHostLookup;
}
