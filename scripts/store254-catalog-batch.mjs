import { readFileSync } from "node:fs";
const args=process.argv.slice(2);
const path=args[args.indexOf("--plan")+1];
if(!args.includes("--plan")||!path)throw Error("Use --plan <reviewed-json-file> [--apply]. Default is a dry run.");
const plan=JSON.parse(readFileSync(path,"utf8"));
if(!Array.isArray(plan.products)||!plan.products.length)throw Error("A products array is required.");
const seen=new Set();
for(const p of plan.products){
  if(typeof p.productId!=="string"||!p.productId||typeof p.expectedTitle!=="string"||!p.expectedTitle||seen.has(p.productId))throw Error("Invalid or duplicate product identity.");
  if(!p.offers&&!p.icecat&&!p.ailyons&&!p.manufacturerImages&&!p.confirmPublish)throw Error("No operation for "+p.expectedTitle);
  if(p.confirmPublish!==undefined&&p.confirmPublish!==true)throw Error("Publication must be explicitly authorized for each item.");
  if(p.ailyons&&p.ailyons.confirmWrittenDisplayRights!==true)throw Error("Owner-confirmed written Ailyons permission is required.");
  if(p.icecat&&p.icecat.confirmDisplayRights!==true)throw Error("Authorized Icecat display rights are required.");
  if(p.offers?.some(o=>!Number.isInteger(o.price)||o.price<=0||!o.sellerName||!/^https:\/\//.test(o.productUrl||"")))throw Error("Verified direct-price offers required.");
  seen.add(p.productId);
}
console.log(JSON.stringify({mode:args.includes("--apply")?"APPLY":"DRY_RUN",products:plan.products.map(p=>({productId:p.productId,title:p.expectedTitle,offers:p.offers?.length||0,photoSource:p.ailyons?"AILYONS":p.icecat?"ICECAT":p.manufacturerImages?"MANUFACTURER_LINKS":"NONE",publish:p.confirmPublish===true}))},null,2));
if(!args.includes("--apply"))process.exit(0);
// Obtain a publisher-scoped OAuth access token through the authorized Store254
// connection workflow. Never read browser cookies or existing ChatGPT secrets.
const token=process.env.STORE254_PUBLISHER_ACCESS_TOKEN;
if(!token)throw Error("An authorized publisher-scoped STORE254_PUBLISHER_ACCESS_TOKEN is required for --apply.");
const endpoint="https://store254.co.ke/api/platform/publisher-mcp";
let sequence=0, blocked=0;
async function call(name,arguments_){
  const response=await fetch(endpoint,{method:"POST",redirect:"error",
    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json, text/event-stream"},
    body:JSON.stringify({jsonrpc:"2.0",id:++sequence,method:"tools/call",params:{name,arguments:arguments_}}),
    signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw Error("Publisher returned "+response.status);
  const data=await response.json();
  if(data.error||data.result?.isError)throw Error(data.error?.message||data.result?.content?.[0]?.text||"Publisher rejected the batch.");
  return data.result.structuredContent;
}
for(let offset=0;offset<plan.products.length;offset+=10){
  const products=plan.products.slice(offset,offset+10);
  const result=await call("apply_verified_catalog_batch",{products});
  console.log(JSON.stringify(result));
  for(const r of result.results||[]){
    if(r.outcome!=="COMPLETE")blocked++;
    const current=await call("get_product",{productId:r.productId}).catch(()=>null);
    console.log(JSON.stringify({productId:r.productId,status:current?.product?.status,imageCount:current?.product?.imageCount,sellerCount:current?.product?.offers?.length}));
  }
}
if(blocked)process.exitCode=2;
