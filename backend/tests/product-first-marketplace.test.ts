import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import frontendWorker from "../../frontend/src/worker";
import backendApp from "../src/index";

const homepage = readFileSync(new URL("../../frontend/index.html",import.meta.url),"utf8");
const model={id:"example-1",slug:"example-television",title:"Example 43 inch TV",description:"Manufacturer model EX43",status:"PUBLISHED",offers:[{sellerName:"Seller",price:12500,offerType:"ONLINE",coverage:"GLOBAL",productUrl:"https://example.test/item"},{sellerName:"Jiji",price:9000,offerType:"ONLINE",coverage:"GLOBAL",productUrl:"https://jiji.co.ke/nairobi/related-model.html"}]};
function env(){
  return {ASSETS:{fetch:async (req:Request)=>new Response(homepage,{headers:{"Content-Type":"text/html"}})},API:{
    fetch:async (req:Request)=>{
      const url=new URL(req.url);
      if(url.pathname==="/api/platform/comparisons/sitemap")return Response.json({success:true,data:[{slug:model.slug,updatedAt:"2026-12-22"}]});
      if(url.pathname.includes("/slug/"))return Response.json({success:true,data:model});
      if(url.pathname==="/api/platform/comparisons")return Response.json({success:true,data:[model],categories:[],pagination:{page:1,limit:50,hasMore:false}});
      return Response.json({success:true,data:[]});
    }
  }} as never;
}
describe("product-first Store254",()=>{
  it("serves the lean catalog with crawlable product links and no checkout", async()=>{
    const response=await frontendWorker.fetch(new Request("https://store254.co.ke/"),env());
    expect(response.status).toBe(200);
    const body=await response.text();
    expect(body).toContain("Find the better deals.");
    expect(body).not.toContain("One product. Many sellers.");
    expect(body).toContain('href="/compare/example-television"');
    expect(body).toContain("From KES 12,500");
    expect(body).not.toContain("From KES 9,000");
    expect(body).toContain('id="request-form"');
    expect(body).toContain('id="report-form"');
    expect(body).not.toContain("marketplace-cart.js");
    expect(body).not.toContain("onboard-modal");
    expect(body).not.toContain("Open your store");
  });
  it("keeps product comparison URLs while retiring old public browsing routes",async()=>{
    const comparison=await frontendWorker.fetch(new Request("https://store254.co.ke/compare/example-television"),env());
    expect(comparison.status).toBe(200);const html=await comparison.text();expect(html).toContain("Example 43 inch TV");expect(html).toContain("Add your price");
    const oldStores=await frontendWorker.fetch(new Request("https://store254.co.ke/stores"),env());
    expect(oldStores.status).toBe(302);expect(oldStores.headers.get("Location")).toContain("/#catalog");
    const oldTenant=await frontendWorker.fetch(new Request("https://old-shop.store254.co.ke/"),env());expect(oldTenant.status).toBe(410);
    const sitemap=await frontendWorker.fetch(new Request("https://store254.co.ke/sitemap.xml"),env());
    expect(await sitemap.text()).toContain("/compare/example-television");
  });
  it("declines old checkout and store registration with explicit retirement",async()=>{
    for(const path of ["/api/platform/register-store","/api/platform/marketplace/checkout","/api/orders/checkout","/api/platform/single-items"]){
      const r=await backendApp.request("https://store254.co.ke"+path,{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://store254.co.ke","CF-Connecting-IP":"fixture-pivot-"+path},body:"{}"},{ENVIRONMENT:"development"} as never);
      expect(r.status).toBe(410);
      expect((await r.json() as any).error.code).toBe("LEGACY_MARKETPLACE_RETIRED");
    }
  });
});
