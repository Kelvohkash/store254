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
    expect(html).toContain("height:clamp(9rem,48vw,13rem)");
    expect(html.indexOf('class="cmp-card cmp-summary-card"')).toBeLessThan(html.indexOf('id="compare-sellers"'));
  });

  it("shows reviewed mapped centres as area references, not verified shop GPS pins", () => {
    const html = buildComparisonPageHtml({id: "located-model", title:"Example", offers:[
      {sellerName:"Mapped shop", price:1500, offerType:"PHYSICAL", coverage:"LOCAL",
       countyId:"county-047", constituencyId:"const-example", locationId:"loc-example", areaLatitude:-1.28, areaLongitude:36.82, locationName:"CBD"},
      {sellerName:"Unlocated shop", price:1600, offerType:"PHYSICAL", coverage:"LOCAL", countyName:"Nairobi"},
    ]}, "located");
    expect(html).toContain('data-town="loc-example"');
    expect(html).toContain("View mapped area (not shop pin)");
    expect(html).toContain("query=-1.28%2C36.82");
    expect(html.match(/View mapped area \(not shop pin\)/g)).toHaveLength(1);
    expect(html).toContain('name="locationId"');
    expect(html).toContain('id="cmp-location-query" role="combobox"');
    expect(html).not.toContain('<select name="countyId"');
    expect(html).toContain('id="cmp-clear-area"');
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
  it("puts title and price first and uses one accessible facts list", () => {
    const html = buildComparisonPageHtml({
      title: 'Vitron 32 inch HTC3218',
      description: 'Frameless TV. Built for compact rooms. -Display: 32-inch HD (1366 × 768) -Tuner: Built-in DVB-T2 · Audio: Dual speakers',
      attributes: { brand: "Vitron" },
      imageUrl: "/api/media/platform/comparison-test.jpg",
      offers: [{ sellerName: "TV seller", price: 9299, productUrl: "https://example.com/tv" }],
    }, "tv-test");
    const body = html.split("<body>")[1];
    expect(body.indexOf('<h1 class="cmp-title"')).toBeLessThan(body.indexOf('id="cmp-stage"'));
    expect(body.indexOf('class="cmp-price-main"')).toBeLessThan(body.indexOf('id="compare-sellers"'));
    expect(body).toContain('href="#compare-sellers">Compare sellers');
    expect(body).toContain('<li>Frameless TV.</li><li>Built for compact rooms.</li>');
    expect(body).toContain('<dt class="cmp-spec-label">Display</dt><dd class="cmp-spec-value">32-inch HD (1366 × 768)</dd>');
    expect(body).toContain('<dt class="cmp-spec-label">Tuner</dt>');
    expect(body).toContain('<dt class="cmp-spec-label">Audio</dt>');
    expect(body.match(/32-inch HD/g)).toHaveLength(1);
    expect(body).not.toContain('platform-comparisons-section');
    expect(body).not.toContain("Condition: Unspecified");
    expect(body).not.toContain("Delivery: Unspecified");
  });

  it("gives products without photos a compact header and retains plain descriptions", () => {
    const html = buildComparisonPageHtml({ title: "Compact speaker", description: "USB power. Fits on a small desk." }, "speaker");
    const body = html.split("<body>")[1];
    expect(body).toContain('class="cmp-hero has-no-photo"');
    expect(body).not.toContain('class="cmp-card cmp-gallery-card"');
    expect(body).toContain('<li>USB power.</li><li>Fits on a small desk.</li>');
    expect(body).not.toContain('id="cmp-add-price"');
  });

  it("keeps mixed seller filters, valid seller actions and known facts", () => {
    const html = buildComparisonPageHtml({
      id: "price-compare", title: "Speaker", offers: [
        { sellerName: "Physical shop", price: 5000, offerType: "PHYSICAL", condition: "NEW", delivery: "YES",
          contactPhone: "0700000000", address: "Nairobi CBD", coverage: "LOCAL" },
        { sellerName: "Online shop", price: 5100, offerType: "ONLINE", productUrl: "https://example.com/speaker" },
      ],
    }, "speaker-prices");
    expect(html).toContain('data-filter-type="ALL" aria-pressed="true"');
    expect(html).toContain('data-filter-type="PHYSICAL" aria-pressed="false"');
    expect(html).toContain('id="cmp-sort-select"');
    expect(html).toContain("New · Delivery available");
    expect(html).toContain("Visit seller");
    expect(html).toContain("Directions");
    expect(html).toContain('id="cmp-add-price" href="#submit-price"');
  });

});
