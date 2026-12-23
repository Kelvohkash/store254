import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

// Direct, non-generative Open Icecat integration. It only stages unmodified,
// entitled images and their license manifest in the private Store254 bucket.
// Nothing is attached to a comparison or published by this command.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = name => { const i=args.indexOf(name); return i<0 ? undefined : args[i+1]; };
const brand = option("--brand"), mpn = option("--mpn"), rawLimit = option("--limit");
const limit = Number(rawLimit || 3), upload = args.includes("--upload");
if (!/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,79}$/.test(brand || "") ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{1,99}$/.test(mpn || "") ||
    !Number.isInteger(limit) || limit < 1 || limit > 5) {
  throw Error("Supply an exact manufacturer brand and MPN, and a limit of 1–5.");
}
const slug = v => v.toLowerCase().replace(/[^a-z0-9._-]/g, "-");
const account = "store254", bucket = "store254", prefix = "icecat-staging/v1/" + slug(brand) + "/" + slug(mpn);
const license = "https://iceclog.com/open-content-license/";
const fairUse = "https://iceclog.com/open-icecat-fair-use-policy/";
const suffix = ["ProductImage","PackshotFront-Center","ProductDetailImage","Packshot","ProductPackagingImage"];
const headers = { Accept: "application/json" };
const query = new URLSearchParams({lang:"EN",shopname:account,Brand:brand,ProductCode:mpn,content:"essentialinfo,gallery"});
// Use only the registered Open Icecat login name, never a Full Icecat API token.
const response = await fetch("https://live-origin.icecat.biz/api?" + query, {headers, redirect:"error",signal:AbortSignal.timeout(15000)});
if(!response.ok) throw Error("Icecat data response " + response.status);
const result=await response.json(), data=result.data;
if(result.msg!=="OK" || data?.DemoAccount!==false || result.ContentErrors?.length ||
    String(data.EssentialInfo?.Brand).toLowerCase()!==brand.toLowerCase() ||
    String(data.EssentialInfo?.ProductCode).toUpperCase()!==mpn.toUpperCase()){
  throw Error("Exact non-demo product identity was not verified.");
}
const eligible=(Array.isArray(data.Gallery)?data.Gallery:[]).filter(a=>String(a.IsPrivate)==="0" && !a.TaxonomyName &&
  suffix.includes(a.Type) && /^\d+$/.test(String(a.ID)) && Number(a.Pic500x500Size)>0 && Number(a.Pic500x500Size)<=2_000_000 && a.Pic500x500)
  .sort((a,b)=>Number(b.IsMain==="Y")-Number(a.IsMain==="Y") || Number(a.No)-Number(b.No));
const assets=[...new Map(eligible.map(a=>[String(a.ID),a])).values()].slice(0,limit);
if(!assets.length) throw Error("No eligible unrestricted gallery images");
console.log(JSON.stringify({brand,mpn,eligible:eligible.length,selected:assets.length,upload}));
if(!upload) process.exit(0);

const dir=mkdtempSync(join(tmpdir(),"store254-icecat-"));
const tempFiles=[];
function put(key, path, type) {
  const result=spawnSync(process.execPath,[join(root,"scripts","wrangler.mjs"),"r2","object","put",bucket+"/"+key,"--remote","--file",path,"--content-type",type,"--cache-control","private, no-store","--config",join(root,"backend","wrangler.toml")],{cwd:root,stdio:"inherit"});
  if(result.error || result.status!==0) throw Error("R2 staging write failed");
}
async function bytes(response, limit) {
  if(!response.body||Number(response.headers.get("content-length"))>limit)throw Error("Image is too large");
  const reader=response.body.getReader(),parts=[];let len=0;
  try {
    for(;;){const {done,value}=await reader.read();if(done)break;len+=value.byteLength;if(len>limit)throw Error("Image is too large");parts.push(Buffer.from(value));}
    return Buffer.concat(parts,len);
  } finally { await reader.cancel().catch(()=>{}); }
}
function typeOf(buf){
  if(buf.length>=4&&buf.subarray(0,3).equals(Buffer.from([255,216,255])))return ["image/jpeg","jpg"];
  if(buf.length>=8&&buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return ["image/png","png"];
  if(buf.length>=12&&buf.subarray(0,4).toString()==="RIFF"&&buf.subarray(8,12).toString()==="WEBP")return ["image/webp","webp"];
  throw Error("Unexpected file format");
}
const manifest={brand,mpn,account,source:"Open Icecat",license,fairUse,attribution:"Database Right data-sheet "+new Date().getUTCFullYear()+" Icecat. All rights reserved.",disclaimer:"Content supplied as is without warranty.",stagedAt:new Date().toISOString(),state:"PRIVATE_STAGING_NOT_APPROVED_FOR_PUBLICATION",assets:[]};
try {
  for(const asset of assets){
    const url=new URL(asset.Pic500x500);
    if(url.protocol!=="https:"||url.hostname!=="images.icecat.biz"||url.username||url.password||url.port)throw Error("Unexpected Icecat image host");
    // Never display or log the signed asset URL, or send our API tokens to the image CDN.
    const media=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(15000)});
    if(!media.ok)throw Error("Icecat image access denied: "+media.status);
    const buffer=await bytes(media,2_000_000), [type,ext]=typeOf(buffer);
    const advertised=(media.headers.get("content-type")||"").split(";")[0].toLowerCase();
    if(advertised!==type)throw Error("Image content type mismatch");
    if(buffer.length!==Number(asset.Pic500x500Size))throw Error("Image byte count differs from catalog");
    const sha=createHash("sha256").update(buffer).digest("hex");
    const key=prefix+"/"+asset.ID+"-"+sha.slice(0,16)+"."+ext;
    const path=join(dir,asset.ID+"."+ext);
    writeFileSync(path,buffer,{flag:"wx"});tempFiles.push(path);
    put(key,path,type);
    manifest.assets.push({key,assetId:String(asset.ID),updated:asset.Updated||null,sourcePath:url.origin+url.pathname,bytes:buffer.length,sha256:sha,type,position:asset.No,main:asset.IsMain==="Y",private:false});
  }
  const out=join(dir,"manifest.json");writeFileSync(out,JSON.stringify(manifest,null,2),{flag:"wx"});tempFiles.push(out);
  // Manifest is staged separately, under the same multi-segment private prefix.
  const manifestKey=prefix+"/manifest-"+Date.now()+".json";put(manifestKey,out,"application/json");
  console.log(JSON.stringify({brand,mpn,staged:manifest.assets.length,manifestKey,assets:manifest.assets.map(a=>({key:a.key,bytes:a.bytes,sha256:a.sha256}))}));
} finally {
  for(const file of tempFiles)unlinkSync(file);
  rmdirSync(dir);
}