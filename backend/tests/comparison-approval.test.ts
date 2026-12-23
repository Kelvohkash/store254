import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { approveComparisonOffer } from "../src/modules/platform/comparison-approval";

function createTestDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of ["0018_product_price_comparisons.sql", "0020_comparison_offer_locations.sql", "0022_comparison_offer_submissions.sql", "0024_comparison_seller_sale_prices.sql"]) {
    sqlite.exec(readFileSync(new URL("../drizzle/" + file, import.meta.url), "utf8"));
  }
  const db = {
    prepare(sql: string) {
      return { bind(...values: (string | number | null)[]) { return { sql, values }; } };
    },
    async batch(statements: { sql: string; values: (string | number | null)[] }[]) {
      sqlite.exec("BEGIN");
      try {
        const result = statements.map(({ sql, values }) => ({
          meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) },
        }));
        sqlite.exec("COMMIT");
        return result;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  sqlite.prepare("INSERT INTO comparison_products (id, title, status, created_at, updated_at) VALUES (?, ?, ?, 1, 1)")
    .run("product", "Example", "PUBLISHED");
  sqlite.prepare("INSERT INTO comparison_submissions (id, product_id, offer_data, contact_email, created_at) VALUES (?, ?, ?, ?, 1)")
    .run("submission", "product", "{}", "seller@example.com");
  return { sqlite, db: db as unknown as D1Database };
}

describe("comparison approval", () => {
  it("publishes once and marks the submission approved", async () => {
    const { sqlite, db } = createTestDatabase();
    const offer = { sellerName: "Shop", price: 2500, originalPrice: 3500, originalPriceCheckedOn: "2026-12-23", offerType: "ONLINE" as const,
      coverage: "GLOBAL" as const, delivery: "YES" as const, condition: "NEW" as const,
      productUrl: "https://example.com/product" };
    expect(await approveComparisonOffer(db, "submission", "product", offer, new Date())).toBe(true);
    expect(await approveComparisonOffer(db, "submission", "product", offer, new Date())).toBe(false);
    expect(sqlite.prepare("SELECT price, original_price, original_price_checked_on, condition, delivery FROM comparison_offers").all())
      .toEqual([{ price: 2500, original_price: 3500, original_price_checked_on: "2026-12-23", condition: "NEW", delivery: "YES" }]);
    expect(sqlite.prepare("SELECT status FROM comparison_submissions").get()).toEqual({ status: "APPROVED" });
    sqlite.close();
  });

  it("preserves an approved mapped shop location", async () => {
    const { sqlite, db } = createTestDatabase();
    const offer = { sellerName: "Shop", price: 2500, offerType: "PHYSICAL" as const,
      coverage: "LOCAL" as const, delivery: "NO" as const, condition: "NEW" as const,
      countyId: "county-047", countyName: "Nairobi", locationId:"loc-fixture", locationName:"CBD", address:"Shop 7" };
    expect(await approveComparisonOffer(db, "submission", "product", offer, new Date())).toBe(true);
    expect(sqlite.prepare("SELECT county_id, location_id, location_name FROM comparison_offers").get())
      .toEqual({ county_id:"county-047", location_id:"loc-fixture", location_name:"CBD" });
    sqlite.close();
  });

  it("does not publish for an unpublished product", async () => {
    const { sqlite, db } = createTestDatabase();
    sqlite.exec("UPDATE comparison_products SET status = 'DRAFT'");
    const offer = { sellerName: "Shop", price: 2500, offerType: "ONLINE" as const,
      delivery: "UNSPECIFIED" as const, condition: "UNSPECIFIED" as const };
    expect(await approveComparisonOffer(db, "submission", "product", offer, new Date())).toBe(false);
    expect(sqlite.prepare("SELECT count(*) AS count FROM comparison_offers").get()).toEqual({ count: 0 });
    sqlite.close();
  });
});
