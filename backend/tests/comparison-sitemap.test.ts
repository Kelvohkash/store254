import { afterAll, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { comparisonsRouter } from "../src/modules/platform/comparisons.routes";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec(`CREATE TABLE comparison_products(
  slug TEXT, updated_at INTEGER, image_url TEXT, image_urls TEXT, status TEXT
)`);
const put = sqlite.prepare("INSERT INTO comparison_products VALUES (?, ?, ?, ?, ?)");
put.run("example", 1798156800, null, JSON.stringify([
  "/api/media/platform/example.webp",
  "https://store254.co.ke/api/media/platform/side.webp?private=value#fragment",
  "/api/platform/comparisons/icecat-image/example/example-photo-42",
  "https://images.icecat.biz/photo.jpg",
  "https://foreign.example/api/media/platform/third-party.webp",
  "//store254.co.ke/api/media/platform/protocol.webp",
  "https://user:password@store254.co.ke/api/media/platform/credential.webp",
  "/api/media/platform/../platform/traversal.webp",
  "/api/media/platform/%2e%2e/unsafe.webp",
  "javascript:alert(1)",
]), "PUBLISHED");
put.run("image-fallback", 1798156800, "/api/media/platform/fallback.webp", "broken json", "PUBLISHED");
put.run("private-draft", 1798156800, "/api/media/platform/draft.webp", "[]", "DRAFT");

const db = {
  prepare(sql: string) {
    return {
      bind(...args: string[]) {
        return {
          async raw() {
            const stmt = sqlite.prepare(sql);
            stmt.setReturnArrays(true);
            return stmt.all(...args);
          },
        };
      },
    };
  },
} as unknown as D1Database;
afterAll(() => sqlite.close());

describe("public comparison sitemap", () => {
  it("returns only published slugs and normalized first-party public photos, never raw restricted refs", async () => {
    const response = await comparisonsRouter.request("https://store254.co.ke/sitemap", {}, { DB: db } as never);
    expect(response.status).toBe(200);
    const result = await response.json() as any;
    expect(result.success).toBe(true);
    expect(result.data).toEqual([
      { slug: "example", updatedAt: expect.any(String), imageUrls: ["/api/media/platform/example.webp", "/api/media/platform/side.webp"] },
      { slug: "image-fallback", updatedAt: expect.any(String), imageUrls: ["/api/media/platform/fallback.webp"] },
    ]);
    expect(JSON.stringify(result)).not.toMatch(/icecat|foreign\.example|private=value|credential|traversal|private-draft/);
  });
});
