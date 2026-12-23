import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { readFileSync } from "node:fs";
import { handleComparisonMcp } from "../src/modules/platform/comparison-mcp";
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
