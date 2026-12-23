import { vi } from "vitest";
// Node does not supply the Cloudflare Worker runtime; production uses the real export.
vi.mock("cloudflare:workers", () => ({ WorkerEntrypoint: class {} }));
