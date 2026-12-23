import { describe, expect, it } from "vitest";
import { buildComparisonPageHtml } from "../../frontend/src/comparison-page";

describe("comparison layout", () => {
  it("shows specific locations and a price submission link", () => {
    const html = buildComparisonPageHtml({
      id: "product", title: "Example", offers: [{
        sellerName: "Shop", price: 1000, offerType: "PHYSICAL", coverage: "LOCAL",
        countyName: "Nairobi", constituencyName: "Starehe", locationName: "CBD",
      }],
    }, "example");
    expect(html).toContain("Nairobi, Starehe, CBD");
    expect(html).toContain('id="cmp-add-price"');
    expect(html).toContain("Add your price");
    expect(html).toContain(".cmp-stage{position:relative;display:grid;place-items:center;width:100%;aspect-ratio:1;");
    expect(html.indexOf('id="compare-sellers"')).toBeLessThan(html.indexOf('class="cmp-card cmp-summary-card"'));
  });

  it("uses exact-model and verified offer metadata without claiming seller stock", () => {
    const first = { sellerName: "Example Seller", price: 1200, productUrl: "https://example.com/listing" };
    const html = buildComparisonPageHtml({ title: "Example Model TV", description: "Model specifications here.",
      offers: [first, { ...first, sellerName: "Another Shop", price: 1400 }, { ...first, price: 0 }] }, "example");
    expect(html).toContain("<title>Example Model TV | Price comparison in Kenya</title>");
    expect(html).toContain('name="description" content="From KES 1,200. Compare Example Model TV from 2 Kenyan sellers.');
    expect(html).toContain('property="product:price:amount" content="1200"');
    const data = (value: string) => JSON.parse(value.match(/<script type="application\/ld\+json">(.+?)<\/script>/s)![1]);
    expect(data(html).offers).toMatchObject({ "@type": "AggregateOffer", lowPrice: 1200, highPrice: 1400, offerCount: 2 });
    expect(data(html).offers.offers[0]).not.toHaveProperty("availability");
    expect(data(buildComparisonPageHtml({ title: "One", offers: [first] }, "one")).offers).toMatchObject({ "@type": "Offer", price: 1200 });
    const empty = buildComparisonPageHtml({ title: "No offers", offers: [] }, "none");
    expect(data(empty)).not.toHaveProperty("offers");
    expect(empty).not.toContain('property="product:price:amount"');
  });
});
