import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("../../frontend/scripts/price-marketplace.js",import.meta.url),"utf8");
const categories=JSON.parse(readFileSync(new URL("../../frontend/scripts/storefront/marketplace-categories.json",import.meta.url),"utf8"));
type E = any;
function elem(tag="div", text=""):E {
 const n:E={tag,textContent:text,value:"",attrs:{},dataset:{},children:[],handlers:{},hidden:false,selectedOptions:[{textContent:"All Kenya"}],
  setAttribute(k:string,v:string){n.attrs[k]=v;},
  append(...nodes:E[]){n.children.push(...nodes);},replaceChildren(...nodes:E[]){n.children=nodes;},addEventListener(name:string,fn:Function){n.handlers[name]=fn;},
  querySelector(){return n.button??=elem("button")},scrollIntoView(){},reset(){n.resetCalled=true;}};
 return n;
}
const flatten=(e:E):E[]=>[e,...(e.children||[]).flatMap(flatten)];
const textOf=(e:E)=>flatten(e).map(n=>n.textContent||"").join(" ");
describe("new Store254 catalog UI",()=>{
 it("browses nested categories, pages through the catalog, searches model, and submits a reviewed request without a store",async()=>{
  const byId=new Map<string,E>();const $=(id:string)=>{if(!byId.has(id))byId.set(id,elem());return byId.get(id)};
  const calls:{url:string;options?:any}[]=[];
  const offer={sellerName:"Test seller",price:9000,coverage:"GLOBAL"};
  const data1=[{id:"t",slug:"tv",title:"Example TV",model:"EX43-B",status:"PUBLISHED",offers:[offer]}, {id:"d",slug:"draft",title:"Draft TV",status:"DRAFT",offers:[offer]}];
  const data2=[{id:"a",slug:"woofer",title:"Example Woofer",status:"PUBLISHED",offers:[offer]}];
  const payload={title:"Example phone",brand:"Example",model:"PH-1",variant:"",category:"Phones",sellerName:"Demo shop",price:"10000",condition:"NEW",delivery:"YES",phone:"0700000000",productUrl:"",location:"Nairobi",contactEmail:"seller@example.test"};
  const context={document:{getElementById:$,createElement:(tag:string)=>elem(tag),createTextNode:(txt:string)=>elem("#text",txt),querySelectorAll:()=>[]},location:new URL("https://store254.example/"),URL,URLSearchParams,FormData:class{constructor(_form:any){return Object.entries(payload)}},fetch:async (url:string,options?:any)=>{
   calls.push({url,options});if(url.includes("marketplace-categories.json"))return {ok:true,json:async()=>categories};
   if(url.includes("/counties"))return {ok:true,json:async()=>({counties:[]})};
   if(url.includes("product-requests"))return {ok:true,json:async()=>({success:true})};
   const page=new URL(url,"https://store254.example").searchParams.get("page");
   return {ok:true,json:async()=>({success:true,data:page==="1"?data1:data2,categories:[],pagination:{hasMore:page==="1"}})};
  }};
  vm.runInNewContext(source,context);await new Promise(resolve=>setTimeout(resolve,30));
  expect(calls.some(c=>c.url.includes("page=2"))).toBe(true);
  expect(textOf($("product-grid"))).toContain("Example TV");expect(textOf($("product-grid"))).toContain("Example Woofer");expect(textOf($("product-grid"))).not.toContain("Draft TV");
  const electronics=$("category-grid").children.find((b:E)=>b.dataset.category==="electronics");electronics.handlers.click();
  expect(textOf($("subcategory-grid"))).toContain("Woofers & audio");
  const tv=$("subcategory-grid").children.find((b:E)=>b.dataset.category==="tvs");tv.handlers.click();
  expect(textOf($("product-grid"))).toContain("Example TV");expect(textOf($("product-grid"))).not.toContain("Example Woofer");
  $("seller-query").value="EX43-B";$("seller-find").handlers.click();expect(flatten($("seller-matches")).find((e:E)=>e.href?.includes("#submit-price")).href).toBe("/compare/tv#submit-price");
  await $("request-form").handlers.submit({preventDefault(){},currentTarget:$("request-form")});
  const send=calls.find(c=>c.url.endsWith("product-requests"));expect(send?.options.method).toBe("POST");expect(JSON.parse(send?.options.body).price).toBe(10000);
  expect(JSON.parse(send?.options.body)).not.toHaveProperty("variant");expect($("request-status").textContent).toContain("Request received");
 });
});
