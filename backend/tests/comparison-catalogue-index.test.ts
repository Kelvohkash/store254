import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

describe("catalogue read index", () => {
  it("removes the expensive sort without changing pagination or exposing drafts", () => {
    const db = new DatabaseSync(":memory:");
    try {
      db.exec(readFileSync(new URL("../drizzle/0018_product_price_comparisons.sql", import.meta.url), "utf8"));
      const insert = db.prepare("INSERT INTO comparison_products(id,title,status,is_featured,created_at,updated_at) VALUES (?,?,?,?,?,?)");
      for (let i = 0; i < 1500; i++) {
        insert.run("id-" + String(i).padStart(5,"0"), "Product " + i, i % 6 === 0 ? "DRAFT" : "PUBLISHED", i % 10 === 0 ? 1 : 0, i, i % 73);
      }
      const query = "SELECT * FROM comparison_products WHERE status=? ORDER BY is_featured DESC,updated_at DESC,id ASC LIMIT ? OFFSET ?";
      const offsets = [0, 50, 550, 1200, 1250];
      const before = offsets.map(offset => db.prepare(query).all("PUBLISHED",51,offset));
      const oldPlan = JSON.stringify(db.prepare("EXPLAIN QUERY PLAN " + query).all("PUBLISHED",51,550));
      expect(oldPlan).toContain("TEMP B-TREE");
      db.exec(readFileSync(new URL("../drizzle/0028_comparison_catalogue_read_index.sql", import.meta.url), "utf8"));
      const newPlan = JSON.stringify(db.prepare("EXPLAIN QUERY PLAN " + query).all("PUBLISHED",51,550));
      expect(newPlan).toContain("comparison_products_catalogue_order_idx");
      expect(newPlan).not.toContain("TEMP B-TREE");
      expect(offsets.map(offset => db.prepare(query).all("PUBLISHED",51,offset))).toEqual(before);
      expect(before.flat().every(row => row.status === "PUBLISHED")).toBe(true);
    } finally {
      db.close();
    }
  });
});
