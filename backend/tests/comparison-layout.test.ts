import { Script, runInNewContext } from "node:vm";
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
    const first = { sellerName: "Example Seller", price: 1200, productUrl: "https://example.com/listing", createdAt: new Date().toISOString() };
    const html = buildComparisonPageHtml({ title: "Example Model TV", description: "Model specifications here.", imageUrl: "/api/media/platform/model-tv.webp",
      offers: [first, { ...first, sellerName: "Another Shop", price: 1400 }, { ...first, price: 0 }] }, "example");
    expect(html).toMatch(/<title>Example Model TV[^<]*KES 1,200[^<]*<\/title>/);
    expect(html).toContain('name="description" content="From KES 1,200. Compare Example Model TV from 2 Kenyan sellers.');
    expect(html).toContain('property="product:price:amount" content="1200"');
    const data = (value: string) => JSON.parse(value.match(/<script type="application\/ld\+json">(.+?)<\/script>/s)![1]);
    expect(data(html).offers).toMatchObject({ "@type": "AggregateOffer", lowPrice: 1200, highPrice: 1400, offerCount: 2 });
    expect(data(html).offers).not.toHaveProperty("availability");
    expect(data(html).offers).not.toHaveProperty("offers");
    expect(data(buildComparisonPageHtml({ title: "One", imageUrl: "/api/media/platform/one.webp", offers: [first] }, "one")).offers).toMatchObject({ "@type": "AggregateOffer", lowPrice: 1200, highPrice: 1200, offerCount: 1 });
    const empty = buildComparisonPageHtml({ title: "No offers", offers: [] }, "none");
    expect(data(empty)).not.toHaveProperty("offers");
    expect(empty).not.toContain('property="product:price:amount"');
  });
  it("mixes approximate Jiji listings into the seller list without influencing the hero or Google metadata", () => {
    const jiji = { sellerName:"Jiji", price:9299, productUrl:"https://jiji.co.ke/nairobi/htc3218a.html" };
    const exact = { sellerName:"Exact shop", price:10200, productUrl:"https://example.com/htc3218",createdAt:new Date().toISOString() };
    const html = buildComparisonPageHtml({title:"Vitron HTC3218",imageUrl:"/api/media/platform/vitron.webp",offers:[jiji,exact]},"vitron");
    expect(html).toContain('href="/terms#jiji-listings"');
    expect(html).toContain("Approximate match; model, price and stock unverified");
    expect(html).not.toContain("Possible matches on Jiji");
    expect(html.indexOf('data-offer-price="9299"')).toBeGreaterThan(html.indexOf('id="cmp-offers-list"'));
    expect(html).toContain('property="product:price:amount" content="10200"');
    expect(html).toContain("KES 9,299");
    const data=JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/s)![1]);
    expect(data.offers).toMatchObject({"@type":"AggregateOffer",lowPrice:10200,highPrice:10200,offerCount:1});
    const only=buildComparisonPageHtml({title:"Potential match",offers:[jiji]},"potential");
    expect(only).not.toContain('property="product:price:amount"');
    expect(only).toContain("Unverified match");
    expect(JSON.parse(only.match(/<script type="application\/ld\+json">(.+?)<\/script>/s)![1])).not.toHaveProperty("offers");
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

describe("large offer explorer", () => {
  function mount(size = 1000, query = "") {
    type Stub = { value: string; hidden: boolean; disabled: boolean; checked: boolean; textContent: string; dataset: Record<string,string>; events: Record<string,()=>void>; querySelectorAll: ()=>Stub[]; querySelector: ()=>null; addEventListener: (name:string, fn:()=>void)=>void; replaceChildren: (...rows:Stub[])=>void; scrollIntoView: ()=>void; classList: {toggle: ()=>void}; setAttribute: ()=>void };
    const nodes = new Map<string, Stub>();
    let visible: Stub[] = [], picker: any;
    const element = (dataset: Record<string,string> = {}): Stub => {
      const events: Record<string,()=>void> = {};
      return {value:"",hidden:false,disabled:false,checked:true,textContent:"",dataset,events,
        querySelectorAll:()=>cards,querySelector:()=>null,addEventListener:(name,fn)=>{events[name]=fn;},
        replaceChildren:(...rows)=>{visible=rows;},scrollIntoView:()=>{},classList:{toggle:()=>{}},setAttribute:()=>{}};
    };
    const cards = Array.from({length:size},(_,i)=>element({
      offerName:"seller "+String(i).padStart(4,"0"),offerSearch:`Seller ${i} ${i%2?"Nairobi":"Murang'a"}`,
      offerPrice:String(1000+i),offerType:i%2?"PHYSICAL":"ONLINE",delivery:i%3===0?"YES":"NO",
      coverage:i%2?"LOCAL":"GLOBAL",county:i%2?"county-047":"",town:i%2?"centre-a":"",
    }));
    const id=(name:string)=>{if(!nodes.has(name))nodes.set(name,element());return nodes.get(name)!;};
    id("cmp-sort-select").value="PRICE_ASC";id("cmp-delivery-filter").value="ALL";
    const buttons=["ALL","ONLINE","PHYSICAL"].map(filterType=>element({filterType}));
    const html=buildComparisonPageHtml({title:"Large example",imageUrl:"/api/media/platform/large.webp",offers:cards.map((card)=>({
      sellerName:card.dataset.offerName,price:Number(card.dataset.offerPrice),offerType:card.dataset.offerType,
      coverage:card.dataset.coverage,delivery:card.dataset.delivery,countyId:card.dataset.county,createdAt:new Date().toISOString(),
    }))},"large-example");
    const inline = html.match(/<script>\s*([\s\S]*?)<\/script>/)![1];
    expect(() => new Script(inline)).not.toThrow();
    const start=html.indexOf("// Retain all public offers for filtering");
    const end=html.indexOf("  })();",start);
    expect(start).toBeGreaterThan(0); expect(end).toBeGreaterThan(start);
    runInNewContext(html.slice(start,end),{
      document:{getElementById:id,querySelectorAll:()=>buttons},URLSearchParams,location:{search:query},
      Store254LocationSearch:{create:(config:any)=>{picker=config;return {clear:()=>{}};}},
      fetch:async()=>({ok:true,json:async()=>({success:true,data:{origin:{id:"centre-a",name:"Test centre"},locations:[]}})}),
    });
    return {id,buttons,get visible(){return visible;},picker,html,change:(name:string,value:string,event="input")=>{id(name).value=value;id(name).events[event]();}};
  }

  it("paginates 1,000 bids, filters all pages, sorts and resets",()=>{
    const m=mount();
    expect(m.visible).toHaveLength(20);
    expect(m.id("cmp-offer-count").textContent).toBe("1,000 of 1,000 offers");
    expect(m.id("cmp-page-label").textContent).toContain("Page 1 of 50");
    m.id("cmp-next-page").events.click();
    expect(m.visible[0].dataset.offerPrice).toBe("1020");
    m.change("cmp-seller-query","Seller 999");
    expect(m.visible).toHaveLength(1);
    expect(m.visible[0].dataset.offerPrice).toBe("1999");
    m.id("cmp-reset-filters").events.click();
    m.change("cmp-min-price","1900");m.change("cmp-max-price","1905");
    expect(m.visible.map(c=>c.dataset.offerPrice)).toEqual(["1900","1901","1902","1903","1904","1905"]);
    m.change("cmp-sort-select","PRICE_DESC","change");
    expect(m.visible[0].dataset.offerPrice).toBe("1905");
    m.buttons[2].events.click();
    expect(m.visible.map(c=>c.dataset.offerPrice)).toEqual(["1905","1903","1901"]);
    m.change("cmp-delivery-filter","YES","change");
    expect(m.visible.map(c=>c.dataset.offerPrice)).toEqual(["1903"]);
    m.change("cmp-min-price","2000");
    expect(m.visible).toHaveLength(0);
    expect(m.id("cmp-no-matches").textContent).toContain("valid price range");
    m.id("cmp-reset-filters").events.click();
    expect(m.visible).toHaveLength(20);
    expect(m.visible[0].dataset.offerPrice).toBe("1000");
    expect(m.html).toContain('"offerCount":1000');
  });

  it("filters a county and optionally includes nationwide offers",()=>{
    const m=mount(40);
    m.picker.onSelect({type:"COUNTY",countyId:"county-047",name:"Nairobi"});
    expect(m.id("cmp-offer-count").textContent).toBe("40 of 40 offers");
    m.id("cmp-include-national").checked=false;m.id("cmp-include-national").events.change();
    expect(m.id("cmp-offer-count").textContent).toBe("20 of 40 offers");
    expect(m.visible.every(c=>c.dataset.county==="county-047")).toBe(true);
    m.id("cmp-clear-area").events.click();
    expect(m.id("cmp-offer-count").textContent).toBe("40 of 40 offers");
  });
});