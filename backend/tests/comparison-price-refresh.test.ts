import { describe, expect, it, vi } from "vitest";
import { approvedUrl, checkSellerLink, parseSellerPrice, refreshIdentity, refreshPublishedSellerPrices, robotsAllows } from "../src/modules/platform/comparison-price-refresh";
import { buildComparisonPageHtml } from "../../frontend/src/comparison-page";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

const identity = {brand:"Vitron",model:"HTC3218"};
const makeProduct=(name="Vitron HTC-3218 Digital TV",price:unknown="9900",availability="InStock",currency="KES")=>({
  "@type":"Product",name,brand:{"@type":"Brand",name:"Vitron"},offers:{"@type":"Offer",price,priceCurrency:currency,availability:"https://schema.org/"+availability},
});
const html=(product:unknown)=>'<html><script type="application/ld+json">'+JSON.stringify(product)+'</script><p>Unrelated KES 100</p></html>';
const response=(value:string,type:string,status=200)=>new Response(value,{status,headers:{"Content-Type":type}});
describe("automatic price refresh",()=>{
  it("extracts a single exact in-stock KES offer and rejects wrong, ambiguous or unsupported prices",()=>{
    expect(parseSellerPrice(html({"@graph":[{"@type":"WebSite"},makeProduct()]}),identity)).toEqual({status:"VERIFIED",price:9900});
    for(const name of ["Vitron HTC3218A TV","Vitron HTC-3218-A TV","Vitron 32 TV","Vitron HTC32180 TV"])
      expect(parseSellerPrice(html(makeProduct(name)),identity)).toEqual({status:"UNVERIFIED"});
    expect(parseSellerPrice(html(makeProduct(undefined,9900,"InStock","USD")),identity).status).toBe("UNVERIFIED");
    expect(parseSellerPrice(html(makeProduct(undefined,"9000-9500")),identity).status).toBe("UNVERIFIED");
    expect(parseSellerPrice(html([makeProduct(),makeProduct()]),identity).status).toBe("UNVERIFIED");
    expect(parseSellerPrice(html({...makeProduct(),offers:{"@type":"AggregateOffer",lowPrice:100}}),identity).status).toBe("UNVERIFIED");
    expect(parseSellerPrice(html(makeProduct(undefined,9900,"OutOfStock")),identity)).toEqual({status:"OUT_OF_STOCK"});
    expect(parseSellerPrice(html(makeProduct()),{...identity,variant:"64GB"}).status).toBe("UNVERIFIED");
  });
  it("only fetches reviewed HTTPS retail hosts and honors robots without following cross-domain redirects",async()=>{
    expect(approvedUrl("http://overtech.co.ke/product/tv")).toBeNull();
    expect(approvedUrl("https://shopit.co.ke/epson-l3250-a4-wi-fi-aio-color-ink-tank-printer.html")).toBeNull(); // Do not replace a verified VAT-inclusive price with an ambiguous tax basis.
    for(const url of ["https://127.0.0.1/product/tv","https://overtech.co.ke.evil.example/item","https://x@overtech.co.ke/item","https://www.jumia.co.ke/slp/tv"]) expect(approvedUrl(url)).toBeNull();
    expect(robotsAllows("User-agent: *\nDisallow: /private\nAllow: /private/public","/private/public")).toBe(true);
    expect(robotsAllows("User-agent: *\nDisallow: /","/product/tv")).toBe(false);
    const blocked=vi.fn(async()=>response("User-agent: *\nDisallow: /","text/plain"));
    expect(await checkSellerLink("https://overtech.co.ke/product/tv",identity,blocked as any)).toEqual({status:"BLOCKED"});
    expect(blocked).toHaveBeenCalledTimes(1);
    const redirect=vi.fn(async(url:string)=>url.endsWith("robots.txt")?response("User-agent: *\nAllow: /","text/plain"):new Response(null,{status:302,headers:{Location:"https://127.0.0.1/internal"}}));
    expect(await checkSellerLink("https://overtech.co.ke/product/tv",identity,redirect as any)).toEqual({status:"BLOCKED"});
    expect(redirect).toHaveBeenCalledTimes(2);
  });
  it("updates a published bid, clears stale sale data, leaves drafts untouched, and checks once daily",async()=>{
    const sql=new DatabaseSync(":memory:");
    sql.exec("CREATE TABLE comparison_products(id TEXT PRIMARY KEY,title TEXT,brand TEXT,model TEXT,variant TEXT,status TEXT); CREATE TABLE comparison_offers(id TEXT PRIMARY KEY,product_id TEXT,price INTEGER,original_price INTEGER,original_price_checked_on TEXT,product_url TEXT,updated_at INTEGER);");
    sql.exec(readFileSync(new URL("../drizzle/0027_comparison_price_refresh.sql",import.meta.url),"utf8"));
    sql.exec("INSERT INTO comparison_products VALUES('p','TV','Vitron','HTC3218',NULL,'PUBLISHED'),('d','TV draft','Vitron','HTC3218',NULL,'DRAFT'); INSERT INTO comparison_offers VALUES('offer','p',10000,12000,'2026-12-21','https://overtech.co.ke/product/tv',10,NULL,NULL,NULL),('draft','d',10000,NULL,NULL,'https://overtech.co.ke/product/tv',10,NULL,NULL,NULL),('failed','p',11000,NULL,NULL,'https://unsupported.example/tv',10,NULL,NULL,NULL);");
    const db={prepare(query:string){const st=sql.prepare(query);return {bind(...args:any[]){return {all:async()=>({results:st.all(...args)}),run:async()=>({meta:{changes:Number(st.run(...args).changes)}})}}}}} as any;
    const fetcher=vi.fn(async(url:string)=>url.endsWith("robots.txt")?response("User-agent: *\nAllow: /","text/plain"):response(html(makeProduct()),"text/html"));
    const now=new Date("2026-12-23T13:00:00Z");
    expect(await refreshPublishedSellerPrices(db,now,fetcher as any)).toMatchObject({VERIFIED:1,UNSUPPORTED:1,changed:1});
    const read=(id:string)=>sql.prepare("select * from comparison_offers where id=?").get(id);
    expect(read("offer")).toMatchObject({price:9900,original_price:null,original_price_checked_on:null,price_refresh_status:"VERIFIED",price_checked_at:Math.floor(now.getTime()/1000)});
    expect(read("draft")).toMatchObject({price:10000,price_refresh_status:null});
    expect(read("failed")).toMatchObject({price:11000,price_refresh_status:"UNSUPPORTED",price_checked_at:null});
    expect(await refreshPublishedSellerPrices(db,now,fetcher as any)).toEqual({});
    expect(fetcher).toHaveBeenCalledTimes(2);
    const tomorrow=new Date(now.getTime()+86400000);
    const sold=vi.fn(async(url:string)=>url.endsWith("robots.txt")?response("User-agent: *\nAllow: /","text/plain"):response(html(makeProduct(undefined,9900,"OutOfStock")),"text/html"));
    await refreshPublishedSellerPrices(db,tomorrow,sold as any);
    expect(read("offer")).toMatchObject({price:9900,price_refresh_status:"OUT_OF_STOCK"});
    sql.close();
  });
  it("shows actual phone, concise directions and checked or unavailable status",()=>{
    const page=buildComparisonPageHtml({title:"TV",offers:[
      {sellerName:"Shop",price:1000,offerType:"PHYSICAL",coverage:"LOCAL",address:"Main Street",contactPhone:"0700 123 456"},
      {sellerName:"Sold out",price:500,priceRefreshStatus:"OUT_OF_STOCK",productUrl:"https://overtech.co.ke/product/tv"},
      {sellerName:"Verified",price:1200,priceRefreshStatus:"VERIFIED",priceCheckedAt:"2026-12-23T10:00:00Z",productUrl:"https://overtech.co.ke/product/tv"},
    ]},"tv");
    expect(page).toContain('href="tel:0700123456"');expect(page).toContain("<span>0700 123 456</span>");
    expect(page).toContain("<span>Directions</span>");expect(page).not.toContain("Directions (address search)");
    expect(page).toContain("Seller reports out of stock");expect(page).toContain("Price checked 23 Dec 2026");
    expect(page).toContain('property="product:price:amount" content="1000"');
  });
});