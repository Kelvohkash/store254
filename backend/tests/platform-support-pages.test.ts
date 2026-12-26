import {describe,it,expect,vi} from "vitest";
import worker from "../../frontend/src/worker";

const api=vi.fn(async()=>new Response(JSON.stringify({success:true,data:[]})));
const assets=vi.fn(async()=>new Response("static fallback",{status:200}));
const env={API:{fetch:api},ASSETS:{fetch:assets}} as any;
const request=(path:string,method="GET",host="store254.co.ke")=>worker.fetch(new Request("https://"+host+path,{method}),env);
describe("Store254 public support pages",()=>{
  it("serves dedicated, indexable pages for buyers and sellers, including HEAD",async()=>{
    for(const [path,title] of [["/about","Why Store254"],["/help","Help &amp; FAQs"],["/terms","Terms &amp; Conditions"],["/privacy","Privacy Policy"]]){
      const res=await request(path);
      expect(res.status).toBe(200);
      expect(res.headers.get("X-Robots-Tag")).toMatch(/^index, follow/);
      expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
      const body=await res.text();
      expect(body).toContain(`<h1>${title}</h1>`);
      expect(body).toContain(`href="https://store254.co.ke${path}"`);
      expect(body).toContain('href="/#report"');
      expect(body).not.toContain("Open Your Store");
      const head=await request(path,"HEAD");expect(head.status).toBe(200);expect(await head.text()).toBe("");
    }
  });
  it("redirects old aliases and trailing slashes to the correct canonical pages",async()=>{
    for(const [old,canonical] of [["/why-us","/about"],["/faq","/help"],["/terms/","/terms"]]){
      const response=await request(old);expect(response.status).toBe(301);expect(response.headers.get("location")).toBe("https://store254.co.ke"+canonical);
    }
    const oldStore=await request("/stores");expect(oldStore.status).toBe(302);expect(oldStore.headers.get("location")).toBe("https://store254.co.ke/#catalog");
    const tenant=await request("/privacy","GET","legacy.store254.co.ke");expect(tenant.status).toBe(302);expect(tenant.headers.get("location")).toBe("https://store254.co.ke/privacy");
  });
  it("adds all live support pages to the public sitemap without reviving old storefront routes",async()=>{
    const res=await request("/sitemap.xml");expect(res.status).toBe(200);const body=await res.text();
    for(const path of ["/about","/help","/terms","/privacy"])expect(body).toContain(`<loc>https://store254.co.ke${path}</loc>`);
    expect(body).not.toContain("<loc>https://store254.co.ke/stores</loc>");
  });
});

describe("public catalogue read cache",()=>{
  it("shares only successful exact public page responses and never caches rate limits or authenticated requests",async()=>{
    const entries=new Map<string,Response>();
    const match=vi.fn(async (req:Request)=>entries.get(req.url)?.clone());
    const put=vi.fn(async(req:Request,res:Response)=>{entries.set(req.url,res.clone())});
    vi.stubGlobal("caches",{default:{match,put}});
    try{
      let hits=0;
      const inner={ASSETS:{fetch:assets},API:{fetch:async(req:Request)=>{
        hits++;
        const page=Number(new URL(req.url).searchParams.get("page"));
        if(page===2)return new Response("too many requests",{status:429,headers:{"Retry-After":"60"}});
        return Response.json({success:true,data:[{id:"product"}],pagination:{page,limit:50,hasMore:true}});
      }}} as any;
      const url="https://store254.co.ke/api/platform/comparisons?page=1&limit=50&licensedPhotos=1";
      expect((await worker.fetch(new Request(url),inner)).status).toBe(200);
      expect((await worker.fetch(new Request(url),inner)).status).toBe(200);expect(hits).toBe(1);
      expect((await worker.fetch(new Request(url,{headers:{Authorization:"Bearer private"}}),inner)).status).toBe(200);expect(hits).toBe(2);
      expect((await worker.fetch(new Request(url+"&extra=1"),inner)).status).toBe(200);expect(hits).toBe(3);
      const rate=url.replace("page=1","page=2");
      for(let i=0;i<2;i++)expect((await worker.fetch(new Request(rate),inner)).status).toBe(429);
      expect(hits).toBe(5);expect(put).toHaveBeenCalledTimes(1);
    }finally{vi.unstubAllGlobals();}
  });
});
