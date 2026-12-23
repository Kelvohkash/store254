import { describe, expect, it } from "vitest";
import { comparisonOfferSchema } from "../src/modules/platform/comparison-offer.schema";
import { buildComparisonPageHtml } from "../../frontend/src/comparison-page";

describe("comparison offer details", () => {
  const online = { sellerName: "Example shop", price: 1200, offerType: "ONLINE" as const, productUrl: "https://example.com/item" };

  it("defaults older offers to unspecified details", () => {
    expect(comparisonOfferSchema.parse(online)).toMatchObject({ condition: "UNSPECIFIED", delivery: "UNSPECIFIED" });
  });

  it("accepts each condition and delivery option", () => {
    for (const condition of ["NEW", "REFURBISHED", "USED", "UNSPECIFIED"]) {
      for (const delivery of ["YES", "NO", "UNSPECIFIED"]) {
        expect(comparisonOfferSchema.parse({ ...online, condition, delivery })).toMatchObject({ condition, delivery });
      }
    }
  });

  it("accepts local physical shops with contact and county details", () => {
    expect(comparisonOfferSchema.safeParse({
      sellerName: "Local shop", price: 1000, offerType: "PHYSICAL", coverage: "LOCAL",
      countyId: "047", countyName: "Nairobi", address: "Main Street",
    }).success).toBe(true);
  });

  it("renders offer details and a submission form on a comparison page", () => {
    const html = buildComparisonPageHtml({
      id: "product-1", title: "Example", offers: [{ ...online, condition: "REFURBISHED", delivery: "YES" }],
    }, "example");
    expect(html).toContain("Condition: Refurbished");
    expect(html).toContain("Delivery: Available");
    expect(html).toContain('id="cmp-submission-form"');
    expect(html).toContain("after Store254 reviews and approves");
  });
});
