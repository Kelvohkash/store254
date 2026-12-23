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
});
