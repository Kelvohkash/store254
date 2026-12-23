import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("../../frontend/scripts/price-marketplace.js",import.meta.url),"utf8");
const pickerSource=readFileSync(new URL("../../frontend/scripts/kenya-location-search.js",import.meta.url),"utf8");
const categories=JSON.parse(readFileSync(new URL("../../frontend/scripts/storefront/marketplace-categories.json",import.meta.url),"utf8"));
type E = any;
function elem(tag="div", text=""):E {
 const n:E={tag,textContent:text,value:"",attrs:{},dataset:{},children:[],handlers:{},hidden:false,selectedOptions:[{textContent:"All Kenya"}],
  setAttribute(k:string,v:string){n.attrs[k]=v;},removeAttribute(k:string){delete n.attrs[k];},focus(){},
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
  vm.runInNewContext(pickerSource,context);vm.runInNewContext(source,context);await new Promise(resolve=>setTimeout(resolve,30));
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
  const county={id:"county-047",name:"Nairobi",countyId:"county-047",countyName:"Nairobi",type:"COUNTY"};
  const constituency={id:"cs-starehe",name:"Starehe",countyId:county.id,countyName:"Nairobi",constituencyId:"cs-starehe",constituencyName:"Starehe",type:"CONSTITUENCY"};
  const ward={id:"ward-cbd",name:"CBD",countyId:county.id,countyName:"Nairobi",constituencyId:constituency.id,constituencyName:"Starehe",type:"WARD",wardId:"ward-cbd",wardName:"CBD"};
  const town={id:"loc-cbd",name:"CBD",countyId:county.id,countyName:"Nairobi",constituencyId:constituency.id,constituencyName:"Starehe",type:"TOWN"};
  const nearby={id:"loc-near",name:"Connected Centre",ring:1,distanceKm:2.1,distanceKind:"linked_centre"};
  const local=(id:string,countyId=county.id)=>({sellerName:id,price:1000,coverage:"LOCAL",countyId,constituencyId:constituency.id,locationId:id,wardId:id===town.id?ward.id:null});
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
    if(url.includes("/locations/search?")){const q=new URL(url,"https://store254.example").searchParams.get("q");return {ok:true,json:async()=>({results:q==="mu"?[{id:"county-021",name:"Muranga",countyId:"county-021",countyName:"Muranga",type:"COUNTY"}]:q==="na"?[county]:q==="sta"?[constituency]:q==="cbd"?[ward,town,{...town,id:"loc-other-cbd",countyName:"Kiambu",constituencyName:"Thika"}]:[]})};}
    if(url.includes("/ripple?"))return {ok:true,json:async()=>({success:true,data:{origin:{...town,mapped:true},directLinks:[nearby],locations:[nearby,{id:"loc-other",name:"Second-hop",ring:2,distanceKm:19,distanceKind:"linked_centre"},{id:"loc-region",ring:3,distanceKm:50,distanceKind:"straight_line"},{id:"loc-distant",ring:4,distanceKm:300,distanceKind:"straight_line"}]}})};
    if(url.includes("/stats"))return {ok:true,json:async()=>({counties:47,constituencies:290,locations:23000,neighbors:184000})};
    if(url.includes("/towns"))return {ok:true,json:async()=>({locations:[town]})};
    return {ok:true,json:async()=>({success:true,data:products,categories:[],pagination:{hasMore:false}})};
   }};
  vm.runInNewContext(pickerSource,context);vm.runInNewContext(source,context);
  const settle=()=>new Promise(resolve=>setTimeout(resolve,30));await settle();
  const grid=()=>textOf($("product-grid"));expect(grid()).toContain("unrelated TV");expect(gpsCalls).toBe(0);expect(textOf($("coverage-label"))).toMatch(/23,000\s+connected centres/);expect($("coverage-label").children).toHaveLength(4);
  const locationInput=$("location-query"), type=async(q:string)=>{locationInput.value=q;locationInput.handlers.input();await new Promise(resolve=>setTimeout(resolve,220));};
  const press=(key:string)=>locationInput.handlers.keydown({key,preventDefault(){},stopPropagation(){}});
  $("nearby-scope").handlers.click();await type("mu");expect(textOf($("location-results"))).toContain("Muranga County");press("Escape");expect($("location-results").hidden).toBe(true);
  await type("na");press("Enter");await settle();
  expect(grid()).toContain("national TV");expect(grid()).toContain("county-only TV");expect(grid()).not.toContain("unrelated TV");
  await type("sta");press("Enter");await settle();
  expect($("results-label").textContent).toContain("Starehe");
  await type("cbd");expect(textOf($("location-results"))).toContain("Kiambu County");press("Enter");await settle();
  expect(grid()).toContain("exact TV");expect(grid()).not.toContain("county-only TV");expect($("results-label").textContent).toContain("CBD Ward");
  await type("cbd");press("ArrowDown");press("ArrowDown");press("ArrowUp");press("Enter");await settle();expect(grid()).toContain("exact TV");expect(grid()).not.toContain("neighbor TV");expect(grid()).not.toContain("county-only TV"); // auto stops once 10 unique exact products
  expect($("ripple-summary").textContent).toContain("Exact centre");
  $("ripple-mode").value="full";$("ripple-mode").handlers.change();expect(grid()).toContain("neighbor TV");expect(grid()).toContain("county-only TV");expect(grid()).toContain("regional TV");expect(grid()).toContain("unrelated TV");expect(grid()).toContain("unmapped TV");expect(grid()).toContain("2.1 km linked-centre");expect(grid()).toContain("Lowest price may be from a farther seller.");
  expect(grid().indexOf("exact TV")).toBeLessThan(grid().indexOf("neighbor TV"));expect(grid().indexOf("neighbor TV")).toBeLessThan(grid().indexOf("regional TV"));
  expect(flatten($("product-grid")).some((e:E)=>e.href?.includes("town=loc-cbd")&&e.href?.includes("ripple=full"))).toBe(true);
  $("ripple-mode").value="exact";$("ripple-mode").handlers.change();expect(grid()).not.toContain("neighbor TV");expect(grid()).not.toContain("national TV");
  $("ripple-mode").value="full";$("ripple-mode").handlers.change();$("national").checked=false;$("national").handlers.change();expect(grid()).not.toContain("national TV");expect(grid()).toContain("unmapped TV");
  $("near-me").handlers.click();await settle();expect(gpsCalls).toBe(1);expect($("location-status").textContent).toContain("manually");
 });
});
