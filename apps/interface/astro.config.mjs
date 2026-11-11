// @ts-check
import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";

// Replace `site` with the real domain once the name and domain are chosen.
export default defineConfig({
  site: "https://example.com",
  i18n: {
    defaultLocale: "fr",
    locales: ["fr", "ar", "en"],
    routing: { prefixDefaultLocale: false },
  },
  integrations: [
    sitemap({
      i18n: {
        defaultLocale: "fr",
        locales: { fr: "fr-MA", ar: "ar-MA", en: "en" },
      },
    }),
  ],
  build: { inlineStylesheets: "auto" },
});
