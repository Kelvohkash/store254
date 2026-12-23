import { writeFileSync } from "node:fs";
const args=process.argv.slice(2);
const out=args[args.indexOf("--out")+1];
if(!args.includes("--out")||!out)throw Error("Use --out <private-plan.json>. Add --apply only with an authorized publisher token and written display rights.");
if(!args.includes("--confirm-owner-rights"))throw Error("The owner must confirm written rights for the official Ailyons Kenya catalogue.");
const origin="https://ailyons.com",collection=origin+"/collections/kenya-4";
let blocked=false;
async function page(url){
 const response=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(20000)});
 if(response.status===403||response.status===429){blocked=true;throw Error("Manufacturer denied access: "+response.status);}
 if(!response.ok)throw Error("Manufacturer HTTP "+response.status);
 const body=await response.text();if(body.length>1_000_000)throw Error("Unexpectedly large manufacturer page");return body;
}
const urls=new Set();
for(let index=1;index<=8;index++){
 const url=index===1?collection:collection+"?page="+index+"&per-page=16";
 const html=await page(url);
 for(const match of html.matchAll(/href=["'](\/products\/ailyons-[a-z0-9-]+)["']/gi))urls.add(origin+match[1]);
}
const pending=[...urls], products=[], issues=[];
for(let offset=0;offset<pending.length&&!blocked;offset+=3){
 const batch=pending.slice(offset,offset+3);
 await Promise.all(batch.map(async url=>{
  try{
   const html=await page(url);
   const title=/<h1[^>]*class=["'][^"']*\bg_name\b[^"']*["'][^>]*>([^<]+)<\/h1>/i.exec(html)?.[1]?.replace(/\s+/g," ").trim();
   const raw=/<div[^>]*class=["'][^"']*\bg_number\b[^"']*["'][^>]*>\s*No\.\s*([^<]+)<\/div>/i.exec(html)?.[1]?.trim();
   const model=raw?.replace(/\s+/g,"").toUpperCase();
   if(!title||!/^ailyons\b/i.test(title)||!model||!(/^[A-Z0-9][A-Z0-9-]{1,40}$/).test(model)||!title.replace(/\s+/g,"").toUpperCase().includes(model))throw Error("Title/model not unambiguous");
   const start=html.search(/<div[^>]*class=["'][^"']*\bgoods_img\b[^"']*["']/i),end=html.search(/<h1[^>]*class=["'][^"']*\bg_name\b[^"']*["']/i);
   if(start<0||end<=start)throw Error("Product gallery unavailable");
   const gallery=html.slice(start,end);
   const images=[...new Set([...gallery.matchAll(/https:\/\/ueeshop\.ly200-cdn\.com\/u_file\/UPAZ\/UPAZ343\/\d{4}\/\d{2}\/products\/[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp)/g)].map(m=>m[0]))].slice(0,3);
   if(!images.length)throw Error("No exact manufacturer gallery images");
   products.push({manufacturerTitle:title,model,manufacturerPage:url,imageUrls:images,confirmWrittenDisplayRights:true});
  }catch(e){issues.push({url,error:String(e)});}
 }));
}
const unique=new Map();
for(const entry of products){
 const previous=unique.get(entry.model);
 if(previous){issues.push({url:entry.manufacturerPage,error:"Duplicate manufacturer model; review before adding"});continue;}
 unique.set(entry.model,entry);
}
const plan={products:[...unique.values()].sort((a,b)=>a.model.localeCompare(b.model)),confirmCreateDrafts:true};
writeFileSync(out,JSON.stringify(plan,null,2));
writeFileSync(out+".issues.json",JSON.stringify({catalogueUrls:urls.size,checked:products.length+issues.length,ready:plan.products.length,issues,stopped:blocked},null,2));
console.log(JSON.stringify({catalogueUrls:urls.size,ready:plan.products.length,issues:issues.length,stopped:blocked,out}));
if(!args.includes("--apply"))process.exit(0);
if(blocked)throw Error("Manufacturer denied a request. Review the partial plan before applying.");
const token=process.env.STORE254_PUBLISHER_ACCESS_TOKEN;if(!token)throw Error("An authorized publisher-scoped OAuth token is required for --apply.");
let sequence=0, failures=0;
for(let offset=0;offset<plan.products.length;offset+=5){
 const response=await fetch("https://store254.co.ke/api/platform/publisher-mcp",{method:"POST",redirect:"error",
  headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json, text/event-stream"},
  body:JSON.stringify({jsonrpc:"2.0",id:++sequence,method:"tools/call",params:{name:"import_ailyons_catalog_drafts",arguments:{products:plan.products.slice(offset,offset+5),confirmCreateDrafts:true}}}),
  signal:AbortSignal.timeout(120000)});
 if(!response.ok)throw Error("Publisher HTTP "+response.status);
 const result=await response.json();if(result.error||result.result?.isError)throw Error(result.error?.message||"Publisher rejected import");
 const results=result.result.structuredContent.results;failures+=results.filter(x=>x.outcome==="BLOCKED").length;console.log(JSON.stringify(results));
}
if(failures)process.exitCode=2;
