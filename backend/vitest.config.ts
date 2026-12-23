import { defineConfig } from "vitest/config";

// Inline the Worker library so the Node-side integration test can supply its
// Cloudflare runtime mock. Production bundling uses the real Worker runtime.
export default defineConfig({
  test: { setupFiles: ["./tests/setup-workers.ts"], server: { deps: { inline: ["@cloudflare/workers-oauth-provider"] } } },
});
