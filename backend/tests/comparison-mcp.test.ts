import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { readFileSync } from "node:fs";
import { handleComparisonMcp } from "../src/modules/platform/comparison-mcp";
import { comparisonOAuth } from "../src/modules/platform/comparison-oauth";
import { sign } from "hono/jwt";
import { vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ WorkerEntrypoint: class {} }));
import type { AppEnv } from "../src/types/context";

function makeDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  function prepare(sql: string, values: (string | number | null)[] = []) {
    const statement = {
      sql, values,
      bind(...args: (string | number | null)[]) { return prepare(sql, args); },
      async run() {
        const result = sqlite.prepare(sql).run(...values);
        return { success: true, meta: { changes: Number(result.changes) }, results: [] };
      },
      async all() { return { success: true, results: sqlite.prepare(sql).all(...values), meta: {} }; },
      async first<T>() { return sqlite.prepare(sql).get(...values) as T | undefined; },
      async raw() {
        const stmt = sqlite.prepare(sql);
        stmt.setReturnArrays(true);
        return stmt.all(...values);
      },
    };
    return statement;
  }
  const db = { prepare, async batch(statements: ReturnType<typeof prepare>[]) {
    sqlite.exec("BEGIN");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      sqlite.exec("COMMIT");
      return results;
    } catch (error) { sqlite.exec("ROLLBACK"); throw error; }
  } };
  return { sqlite, db: db as unknown as D1Database };
}

describe("Store254 comparison MCP", () => {
  const { sqlite, db } = makeDatabase();
  const app = new Hono<AppEnv>();
  app.post("/mcp", handleComparisonMcp);
  let sequence = 0;
  const rpc = async (method: string, params: Record<string, unknown> = {}) => {
    const response = await app.request("/mcp", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++sequence, method, params }) }, { DB: db });
    return await response.json() as any;
  };
  const offer = { sellerName: "Example", price: 12000, offerType: "ONLINE", coverage: "GLOBAL",
    productUrl: "https://example.com/product", condition: "NEW", delivery: "YES" };

  beforeAll(() => {
    for (const file of ["0018_product_price_comparisons.sql", "0019_comparison_catalog_filters.sql",
      "0020_comparison_offer_locations.sql", "0021_comparison_product_galleries.sql", "0022_comparison_offer_submissions.sql"]) {
      sqlite.exec(readFileSync(new URL("../drizzle/" + file, import.meta.url), "utf8"));
    }
  });
  afterAll(() => sqlite.close());

  it("advertises tools and creates image-free drafts", async () => {
    const init = await rpc("initialize", { protocolVersion: "2025-11-25" });
    expect(init.result.protocolVersion).toBe("2025-11-25");
    const list = await rpc("tools/list");
    expect(list.result.tools.map((t: { name: string }) => t.name)).toContain("create_product_drafts");
    expect(list.result.tools.find((t: { name: string }) => t.name === "search_products").annotations.readOnlyHint).toBe(true);
    expect(list.result.tools.find((t: { name: string }) => t.name === "create_product_drafts").annotations.readOnlyHint).toBe(false);
    const created = await rpc("tools/call", { name: "create_product_drafts", arguments: {
      products: [{ title: "Example 32 inch", description: "A 32 inch television.", offers: [offer] }],
    } });
    expect(created.result.structuredContent.results[0].outcome).toBe("DRAFT_CREATED");
    const row = sqlite.prepare("SELECT id, status, image_url, image_urls FROM comparison_products").get() as any;
    expect(row).toMatchObject({ status: "DRAFT", image_url: null });
    expect(JSON.parse(row.image_urls)).toEqual([]);
    const found = await rpc("tools/call", { name: "search_products", arguments: { query: "Example" } });
    expect(found.result.structuredContent.products[0].id).toBe(row.id);
    const updated = await rpc("tools/call", { name: "update_product_draft", arguments: { productId: row.id, description: "Updated description." } });
    expect(updated.result.structuredContent.status).toBe("DRAFT");
    const prompt = await rpc("prompts/get", { name: "research_products", arguments: { products: "Example 32 inch" } });
    expect(prompt.result.messages[0].content.text).toContain("Never invent facts");
  });

  it("rejects images and keeps published-product prices pending", async () => {
    const bad = await rpc("tools/call", { name: "create_product_drafts", arguments: {
      products: [{ title: "Other", description: "Example", offers: [offer], imageUrls: ["https://example.com/image"] }],
    } });
    expect(bad.result.isError).toBe(true);
    const row = sqlite.prepare("SELECT id FROM comparison_products LIMIT 1").get() as { id: string };
    sqlite.prepare("UPDATE comparison_products SET status = 'PUBLISHED' WHERE id = ?").run(row.id);
    const submitted = await rpc("tools/call", { name: "submit_seller_prices", arguments: {
      productId: row.id, contactEmail: "review@example.com", offers: [offer],
    } });
    expect(submitted.result.structuredContent.status).toBe("PENDING");
    const status = await rpc("tools/call", { name: "get_review_status", arguments: {
      submissionId: submitted.result.structuredContent.submissionIds[0],
    } });
    expect(status.result.structuredContent.submission.status).toBe("PENDING");
    expect(sqlite.prepare("SELECT count(*) AS count FROM comparison_offers").get()).toEqual({ count: 1 });
  });
});

describe("Store254 remote MCP connection", () => {
  const origin = "https://store254.co.ke";
  const authorize = origin + "/api/platform/agent-oauth/authorize";
  const tokenEndpoint = origin + "/api/platform/agent-oauth/token";
  const endpoint = origin + "/api/platform/mcp";
  const adminSecret = "test-only-store254-platform-admin-signing-secret";
  const { sqlite, db } = makeDatabase();
  const memory = new Map<string, { value: string; metadata?: unknown }>();
  const kv = {
    async get(key: string, options?: string | { type?: string }) {
      const value = memory.get(key)?.value ?? null;
      return value !== null && (options === "json" || (typeof options === "object" && options?.type === "json"))
        ? JSON.parse(value) : value;
    },
    async getWithMetadata(key: string, options?: string | { type?: string }) {
      const entry = memory.get(key);
      const value = entry?.value ?? null;
      return { value: value !== null && (options === "json" || (typeof options === "object" && options?.type === "json"))
        ? JSON.parse(value) : value, metadata: entry?.metadata ?? null };
    },
    async put(key: string, value: string, options?: { metadata?: unknown }) {
      memory.set(key, { value, metadata: options?.metadata });
    },
    async delete(key: string) { memory.delete(key); },
    async list(options?: { prefix?: string }) {
      return { list_complete: true, keys: [...memory].filter(([key]) => key.startsWith(options?.prefix ?? ""))
        .map(([name, record]) => ({ name, metadata: record.metadata })) };
    },
  } as unknown as KVNamespace;
  const env = { DB: db, OAUTH_KV: kv, PLATFORM_ADMIN_JWT_SECRET: adminSecret };
  const ctx = { waitUntil(p: Promise<unknown>) { void p.catch(() => undefined); }, passThroughOnException() {}, props: {} };
  const send = (url: string, init?: RequestInit) =>
    comparisonOAuth.fetch(new Request(url, init), env, ctx as unknown as Parameters<typeof comparisonOAuth.fetch>[2]);
  const mcp = (method: string, bearer?: string, params?: Record<string, unknown>) => send(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream",
      ...(bearer ? { Authorization: "Bearer " + bearer } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const oauthForm = (body: Record<string, string>, cookie?: string) => ({
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
    body: new URLSearchParams(body),
  });
  beforeAll(() => {
    for (const file of ["0018_product_price_comparisons.sql", "0019_comparison_catalog_filters.sql",
      "0020_comparison_offer_locations.sql", "0021_comparison_product_galleries.sql", "0022_comparison_offer_submissions.sql"]) {
      sqlite.exec(readFileSync(new URL("../drizzle/" + file, import.meta.url), "utf8"));
    }
  });
  afterAll(() => sqlite.close());

  it("connects through OAuth with approval, writes an unpublished draft and revokes access", async () => {
    const missing = await mcp("initialize");
    expect(missing.status).toBe(401);
    expect(missing.headers.get("WWW-Authenticate")).toContain("resource_metadata");
    const discovery = await send(origin + "/.well-known/oauth-protected-resource/api/platform/mcp");
    expect(await discovery.json()).toMatchObject({ resource: endpoint, authorization_servers: [origin] });
    const as = await send(origin + "/.well-known/oauth-authorization-server");
    expect(await as.json()).toMatchObject({ authorization_endpoint: authorize, token_endpoint: tokenEndpoint });

    const redirectUri = "https://client.example/oauth/callback";
    const register = await send(origin + "/api/platform/agent-oauth/register", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: "Test agent", redirect_uris: [redirectUri], token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }),
    });
    expect(register.status).toBe(201);
    const client = await register.json() as { client_id: string };
    const verifier = "test-verifier-for-store254-only-12345678901234567890";
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const query = new URLSearchParams({ client_id: client.client_id, redirect_uri: redirectUri, response_type: "code",
      scope: "store254:comparisons:draft offline_access", state: "test-state", resource: endpoint,
      code_challenge: challenge, code_challenge_method: "S256" });
    const signedOut = await send(authorize + "?" + query);
    expect(await signedOut.text()).toContain("Continue on Store254");
    const now = Math.floor(Date.now() / 1000);
    const admin = await sign({ sub: "super-admin", role: "SUPER_ADMIN", iss: "store254-platform",
      aud: "store254-platform-admin", iat: now, exp: now + 300 }, adminSecret, "HS256");
    const adminCookie = "__Host-store254_admin_session=" + admin;
    const consent = await send(authorize + "?" + query, { headers: { Cookie: adminCookie } });
    expect(consent.status).toBe(200);
    const content = await consent.text();
    expect(content).toContain("Test agent");
    expect(content).toContain("client.example");
    const handle = content.match(/name="handle" value="([^"]+)"/)?.[1];
    const cookie = consent.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
    expect(handle).toBeTruthy();
    expect(cookie).toContain("__Host-store254-agent-");
    const approval = await send(authorize, oauthForm({ handle: handle!, decision: "approve" }, adminCookie + "; " + cookie));
    expect(approval.status).toBe(303);
    const redirect = new URL(approval.headers.get("Location")!);
    expect(redirect.origin + redirect.pathname).toBe(redirectUri);
    expect(redirect.searchParams.get("state")).toBe("test-state");
    const exchange = await send(tokenEndpoint, oauthForm({ client_id: client.client_id, grant_type: "authorization_code",
      redirect_uri: redirectUri, resource: endpoint, code_verifier: verifier, code: redirect.searchParams.get("code")! }));
    expect(exchange.status).toBe(200);
    const { access_token, refresh_token } = await exchange.json() as { access_token: string; refresh_token: string };
    expect(refresh_token).toBeTruthy();
    const tools = await (await mcp("tools/list", access_token)).json() as { result: { tools: { name: string }[] } };
    expect(tools.result.tools.map(t => t.name)).toContain("create_product_drafts");
    expect(tools.result.tools.every(t => !/publish|delete/.test(t.name))).toBe(true);
    const draftResponse = await mcp("tools/call", access_token, { name: "create_product_drafts", arguments: {
      products: [{ title: "Remote Test TV", description: "Synthetic test only",
        offers: [{ sellerName: "Example", price: 12000, offerType: "ONLINE", coverage: "GLOBAL",
          productUrl: "https://example.com/tv" }] }],
    } });
    expect(await draftResponse.json()).toMatchObject({ result: { structuredContent: { results: [{ outcome: "DRAFT_CREATED" }] } } });
    expect(sqlite.prepare("SELECT title, status FROM comparison_products").get()).toMatchObject({ title: "Remote Test TV", status: "DRAFT" });
    const connections = origin + "/api/platform/agent-oauth/connections";
    const listing = await send(connections, { headers: { Cookie: adminCookie } });
    const grant = (await listing.text()).match(/name="grant" value="([^"]+)"/)?.[1];
    expect(grant).toBeTruthy();
    const revoke = await send(connections, oauthForm({ grant: grant! }, adminCookie));
    expect(revoke.status).toBe(303);
    expect((await mcp("tools/list", access_token)).status).toBe(401);
  });
});
