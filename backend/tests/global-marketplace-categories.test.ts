import { describe, expect, it } from "vitest";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import { marketplaceCategoryCondition } from "../src/modules/platform/search.service";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../../frontend/scripts/storefront/marketplace-search.js", import.meta.url), "utf8");
const categories = JSON.parse(readFileSync(new URL("../../frontend/scripts/storefront/marketplace-categories.json", import.meta.url), "utf8"));
describe("nationwide marketplace categories", () => {
  it("binds category terms using exact word boundaries before search candidates are limited", () => {
    const dialect = new SQLiteSyncDialect();
    const tv = dialect.sqlToQuery(marketplaceCategoryCondition("tvs")!);
    expect(tv.params).toContain("% tv %");
    expect(tv.params).toContain("% televisions %");
    const electronics = dialect.sqlToQuery(marketplaceCategoryCondition("electronics")!);
    expect(electronics.params).toContain("% woofer %");
    expect(electronics.params).toContain("% phone %");
    expect(electronics.params).toContain("% tv %");
    expect(electronics.params.length).toBeLessThan(75);
    const housing = dialect.sqlToQuery(marketplaceCategoryCondition("vacant-houses")!);
    expect(housing.params).toContain("% apartment %");
    expect(housing.params).not.toContain("% housing %");
    expect(housing.params.length).toBeLessThan(30);
    expect(dialect.sqlToQuery(marketplaceCategoryCondition("services")!).params).toContain("SERVICE");
    expect(marketplaceCategoryCondition("not-a-category")).toBeUndefined();
  });

  it("searches immediately, then switches categories and scopes without prompting for location", async () => {
    const calls: URL[] = [];
    const handlers: Record<string, Function> = {};
    let pickerCalls = 0;
    const elems: Record<string, any> = {};
    function element() {
      const node: any = {
        value: "", textContent: "", innerHTML: "", dataset: {}, children: [], attrs: {},
        classList: { add() {}, remove() {}, toggle() {} },
        setAttribute(k: string,v: string){ node.attrs[k] = v; },
        addEventListener(k: string,cb: Function){ node[k] = cb; },
        append(...children: any[]){ node.children.push(...children); },
        replaceChildren(){ node.children=[]; },
        querySelectorAll(){ return node.children; },
      };
      return node;
    }
    const el = (id: string) => elems[id] ??= element();
    const context: any = {
      document: {
        getElementById: el, createElement: element, addEventListener() {},
        documentElement: {dataset: {}},
        querySelectorAll(s: string){ return s === "[data-marketplace-category]" ? el("marketplace-category-grid").children : []; },
      },
      window: null, location: new URL("https://store254.example/"), URL, URLSearchParams, AbortController,
      CustomEvent: class {}, localStorage: {getItem: () => null, setItem(){},removeItem(){}}, clearTimeout,setTimeout,
      addEventListener(name: string,fn: Function){ handlers[name] = fn; },dispatchEvent(){},
      openBuyerWelcomeModal(){pickerCalls++;}, escapeHtml: (s: unknown) => String(s ?? ""),
      fetch: async () => ({ok:true,json:async()=>categories}),
      apiFetch: async (path: string) => {
        const url=new URL(path,"https://store254.example"); calls.push(url);
        if(url.pathname.endsWith("/comparisons")) return {ok:true,data:{success:true,categories:[],data:[
          {id:"tv",slug:"tv",status:"PUBLISHED",title:"Vitron Smart TV",offers:[{sellerName:"TV shop",price:9000,coverage:"LOCAL",countyId:"county-a"}]},
          {id:"audio",slug:"speaker",status:"PUBLISHED",title:"Speaker",offers:[{sellerName:"Speaker shop",price:500,coverage:"GLOBAL"}]},
          {id:"draft",slug:"draft",status:"DRAFT",title:"Draft TV",offers:[{price:100}]},
        ]}};
        const cat=url.searchParams.get("category");
        const q=url.searchParams.get("q");
        const products=[{id:"rent",title:"Bedsitter apartment",categoryName:"Vacant houses",basePrice:5000,store:{name:"Owner"},itemType:"SERVICE",inStock:true}];
        return {ok:true,data:{success:true,results:cat==="vacant-houses" || !cat && !q ? products : []}};
      },
    };
    context.window=context;
    vm.runInNewContext(source,context);
    handlers.DOMContentLoaded();
    await new Promise(resolve=>setTimeout(resolve,20));
    expect(el("marketplace-category-grid").children.length).toBe(categories.filter((c:any)=>!c.parent).length+1);
    expect(el("marketplace-subcategory-panel").hidden).toBe(true);
    await context.runMarketplaceProductSearch("TV",{userInitiated:true});
    expect(pickerCalls).toBe(0);
    expect(el("marketplace-search-results").innerHTML).toContain("Vitron Smart TV");
    expect(el("marketplace-search-results").innerHTML).not.toContain("Speaker shop");
    expect(el("marketplace-search-results").innerHTML).not.toContain("Draft TV");
    expect(el("marketplace-ripple-headline").textContent).toContain("across Kenya");
    await context.setMarketplaceCategory("electronics");
    expect(el("marketplace-subcategory-panel").hidden).toBe(false);
    expect(el("marketplace-subcategory-grid").children.map((b:any)=>b.dataset.marketplaceCategory)).toEqual(["electronics","tvs","audio","phones","computers","electronic-accessories"]);
    expect(el("marketplace-search-results").innerHTML).toContain("Vitron Smart TV");
    expect(el("marketplace-search-results").innerHTML).toContain("Speaker");
    await context.setMarketplaceCategory("tvs");
    expect(el("marketplace-search-results").innerHTML).not.toContain("Speaker");
    expect(el("marketplace-category-grid").children.find((b:any)=>b.dataset.marketplaceCategory==="electronics").attrs["aria-pressed"]).toBe("true");
    context.setMarketplaceCategory("vacant-houses");
    await new Promise(resolve=>setTimeout(resolve,20));
    expect(calls[calls.length-1].searchParams.get("category")).toBe("vacant-houses");
    expect(el("marketplace-search-results").innerHTML).toContain("Bedsitter apartment");
    expect(el("marketplace-search-results").innerHTML).not.toContain("Vitron Smart TV");
    context.chooseMarketplaceNearbyScope();
    expect(pickerCalls).toBe(1);
  });
});
