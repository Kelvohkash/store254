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

describe("connected location discovery",()=>{
 it("retains nationwide default, scopes local listings by county and centre, and expands only selected connected locations",async()=>{
  const byId=new Map<string,E>();const $=(id:string)=>{if(!byId.has(id))byId.set(id,elem());return byId.get(id)};
  const calls:string[]=[];
  const county={id:"county-047",name:"Nairobi"};
  const constituency={id:"cs-starehe",name:"Starehe"};
  const town={id:"loc-cbd",name:"CBD",countyId:county.id,constituencyId:constituency.id,constituencyName:"Starehe"};
  const nearby={id:"loc-near",name:"Connected Centre",ring:1,distanceKm:2.1,distanceKind:"linked_centre"};
  const local=(id:string,countyId=county.id)=>({sellerName:id,price:1000,coverage:"LOCAL",countyId,constituencyId:constituency.id,locationId:id});
  const product=(id:string,offer:any)=>({id,slug:id,title:id+" TV",status:"PUBLISHED",offers:[offer]});
  const products=[product("national",{sellerName:"National",price:3000,coverage:"GLOBAL"}),
    product("exact",local(town.id)),product("neighbor",local(nearby.id,"county-022")),product("county-only",local("loc-other")),
    product("unrelated",local("loc-distant","county-045")),product("regional",local("loc-region","county-034")),product("unmapped",local("loc-unmapped","county-045"))];
  products[1].offers.push({sellerName:"Cheaper nationwide",price:500,coverage:"GLOBAL"});
  for(let i=0;i<10;i++)products.push(product("nearstop-"+i,local(town.id)));
  products.push(product("nearstop-far",local("loc-distant","county-045")));
  let gpsCalls=0;
  const context={document:{getElementById:$,createElement:(tag:string)=>elem(tag),createTextNode:(txt:string)=>elem("#text",txt),querySelectorAll:()=>[]},
   location:new URL("https://store254.example/"),URL,URLSearchParams,clearTimeout,setTimeout, navigator:{geolocation:{getCurrentPosition(_ok:any,reject:any){gpsCalls++;reject(new Error("denied"))}}},
   fetch:async (url:string)=>{
    calls.push(url);if(url.includes("marketplace-categories.json"))return {ok:true,json:async()=>categories};
    if(url.includes("/counties"))return {ok:true,json:async()=>({counties:[county]})};
    if(url.includes("/constituencies"))return {ok:true,json:async()=>({constituencies:[constituency]})};
    if(url.includes("/ripple?"))return {ok:true,json:async()=>({success:true,data:{origin:{...town,mapped:true},directLinks:[nearby],locations:[nearby,{id:"loc-other",name:"Second-hop",ring:2,distanceKm:19,distanceKind:"linked_centre"},{id:"loc-region",ring:3,distanceKm:50,distanceKind:"straight_line"},{id:"loc-distant",ring:4,distanceKm:300,distanceKind:"straight_line"}]}})};
    if(url.includes("/stats"))return {ok:true,json:async()=>({counties:47,constituencies:290,locations:23000,neighbors:184000})};
    if(url.includes("/towns"))return {ok:true,json:async()=>({locations:[town]})};
    return {ok:true,json:async()=>({success:true,data:products,categories:[],pagination:{hasMore:false}})};
   }};
  vm.runInNewContext(source,context);
  const settle=()=>new Promise(resolve=>setTimeout(resolve,30));await settle();
  const grid=()=>textOf($("product-grid"));expect(grid()).toContain("unrelated TV");expect(gpsCalls).toBe(0);expect($("coverage-label").textContent).toContain("23,000 connected centres");
  $("county").value=county.id;$("county").selectedOptions=[{textContent:"Nairobi"}];$("national").checked=true;$("county").handlers.change();await settle();
  expect(calls.some(url=>url.includes("constituencies?countyId=county-047"))).toBe(true);
  expect(grid()).toContain("national TV");expect(grid()).toContain("county-only TV");expect(grid()).not.toContain("unrelated TV");
  $("constituency").value=constituency.id;$("constituency").selectedOptions=[{textContent:constituency.name}];$("constituency").handlers.change();await settle();
  expect(calls.some(url=>url.includes("constituencyId=cs-starehe"))).toBe(true);
  $("town").value=town.id;$("town").handlers.change();await settle();expect(grid()).toContain("exact TV");expect(grid()).not.toContain("neighbor TV");expect(grid()).not.toContain("county-only TV"); // auto stops once 10 unique exact products
  expect($("ripple-summary").textContent).toContain("Exact centre");
  $("ripple-mode").value="full";$("ripple-mode").handlers.change();expect(grid()).toContain("neighbor TV");expect(grid()).toContain("county-only TV");expect(grid()).toContain("regional TV");expect(grid()).toContain("unrelated TV");expect(grid()).toContain("unmapped TV");expect(grid()).toContain("2.1 km linked-centre");expect(grid()).toContain("Lowest price may be from a farther seller.");
  expect(grid().indexOf("exact TV")).toBeLessThan(grid().indexOf("neighbor TV"));expect(grid().indexOf("neighbor TV")).toBeLessThan(grid().indexOf("regional TV"));
  expect(flatten($("product-grid")).some((e:E)=>e.href?.includes("town=loc-cbd")&&e.href?.includes("ripple=full"))).toBe(true);
  $("ripple-mode").value="exact";$("ripple-mode").handlers.change();expect(grid()).not.toContain("neighbor TV");expect(grid()).not.toContain("national TV");
  $("ripple-mode").value="full";$("ripple-mode").handlers.change();$("national").checked=false;$("national").handlers.change();expect(grid()).not.toContain("national TV");expect(grid()).toContain("unmapped TV");
  $("near-me").handlers.click();await settle();expect(gpsCalls).toBe(1);expect($("location-status").textContent).toContain("manually");
 });
});
