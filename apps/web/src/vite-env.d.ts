/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public Fastify API origin, e.g. https://api.example.com. Never put secrets in VITE_ variables. */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
