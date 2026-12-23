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

  it("requires a higher original price, same-listing URL, and real verification date", () => {
    const checkedOn = new Date().toISOString().slice(0, 10);
    expect(comparisonOfferSchema.safeParse({ ...online, originalPrice: 1600, originalPriceCheckedOn: checkedOn }).success).toBe(true);
    expect(comparisonOfferSchema.safeParse({ ...online, originalPrice: 1200, originalPriceCheckedOn: checkedOn }).success).toBe(false);
    expect(comparisonOfferSchema.safeParse({ ...online, originalPrice: 1600 }).success).toBe(false);
    expect(comparisonOfferSchema.safeParse({ ...online, originalPrice: 1600, originalPriceCheckedOn: "2020-02-30" }).success).toBe(false);
    expect(comparisonOfferSchema.safeParse({ ...online, originalPrice: 1600, originalPriceCheckedOn: "2999-01-01" }).success).toBe(false);
    expect(comparisonOfferSchema.safeParse({ ...online, originalPrice: 1600, originalPriceCheckedOn: checkedOn, offerType: "PHYSICAL", address: "Main Street", productUrl: null }).success).toBe(false);
  });

  it("shows a fresh seller discount but not an expired price pair or a benchmark as a sale", () => {
    const checkedOn = new Date().toISOString().slice(0, 10);
    const rendering = (date: string) => buildComparisonPageHtml({ id:"sale", title:"Example", marketPrice:9000,
      offers:[{...online, originalPrice:1600, originalPriceCheckedOn:date}] }, "sale");
    const fresh = rendering(checkedOn);
    expect(fresh).toContain("Seller’s listed original");
    expect(fresh).toContain("<s>KES 1,600</s>");
    expect(fresh).toContain(">Offer price</span>");
    expect(fresh).not.toContain("<s>KES 9,000</s>");
    const expired = rendering("2010-01-01");
    expect(expired).not.toContain("Seller’s listed original");
    expect(expired).toContain(">KES 1,200</strong>");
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
