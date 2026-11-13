# API clients

This directory configures infrastructure clients for this application. Shared
adapter implementations stay in `@software/infra` and `@software/crypto`.

- `assistant.ts`: the shared assistant HTTP client.
- `email.ts`: an encrypted email publisher using the API's existing job queue.
  The publisher does not start or stop that queue.
- `jobs.ts`: the API producer connection. `bootstrap/jobs.ts` selects its jobs.
- `keys.ts`: the shared configured encryption key provider.
- `redis.ts`: Redis URL, TLS and environment namespace configuration. Each caller
  retains its own connection and chooses its timeouts and retry policy.

Bootstrap composes these clients with services and policies. Feature modules
receive dependencies; auth owns message content and token links. The worker owns
email delivery and its provider transport.

`app/runtime.ts` owns client shutdown. Import this directory through `index.ts`.
