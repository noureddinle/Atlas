export interface RecordedRequest {
  readonly url: URL;
  readonly method: string;
  readonly headers: Headers;
  readonly body: unknown;
  readonly init: RequestInit;
}

export type FakeHandler = (request: RecordedRequest) => Response | Promise<Response>;

/**
 * Fetch double that records requests. By default it rejects with AbortError
 * when the request signal aborts, like browser fetch; `ignoreAbort` models a
 * response that was already on its way when the signal fired.
 */
export function createFakeFetch(handler: FakeHandler, options: { ignoreAbort?: boolean } = {}) {
  const requests: RecordedRequest[] = [];
  const fetch = (input: string, init: RequestInit): Promise<Response> => {
    const request: RecordedRequest = {
      url: new URL(input),
      method: init.method ?? "GET",
      headers: new Headers(init.headers),
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
      init,
    };
    requests.push(request);
    return new Promise<Response>((resolve, reject) => {
      const signal = init.signal;
      if (!options.ignoreAbort && signal) {
        if (signal.aborted) return reject(new DOMException("Aborted", "AbortError"));
        signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), {
          once: true,
        });
      }
      Promise.resolve()
        .then(() => handler(request))
        .then(resolve, reject);
    });
  };
  return { fetch, requests };
}

export function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function apiError(status: number, code: string, message = "Request failed.") {
  return json(status, { error: { code, message } });
}

export class Deferred<T> {
  readonly promise: Promise<T>;
  resolve: (value: T) => void = () => undefined;
  reject: (reason: unknown) => void = () => undefined;

  constructor() {
    this.promise = new Promise<T>((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
    });
  }
}
