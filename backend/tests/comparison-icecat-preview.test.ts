import { describe, expect, it } from "vitest";
import { readIcecatPreview, readIcecatPreviewImage } from "../src/modules/platform/comparison-icecat-preview";

const prefix = "icecat-staging/v1/epson/c11cj67418/";
const identity = { brand: "Epson", model: "C11CJ67418" };
const bytes = new Uint8Array([255,216,255,224,1,2,3,4]).buffer;
async function fixture(mutator?: (manifest: any) => void, corrupt = false) {
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");
  const key = prefix + "123-" + hash.slice(0,16) + ".jpg";
  const manifest = { brand: "Epson", mpn: "C11CJ67418", state: "PRIVATE_STAGING_NOT_APPROVED_FOR_PUBLICATION",
    source: "Open Icecat", license: "https://iceclog.com/open-content-license/",
    fairUse: "https://iceclog.com/open-icecat-fair-use-policy/", disclaimer: "Content supplied as is without warranty.", attribution: "Database Right data-sheet 2026 Icecat. All rights reserved.",
    assets: [{ assetId:"123", sourcePath:"https://images.icecat.biz/example.jpg", key, sha256:hash, bytes:8, type:"image/jpeg", private:false, main:true,position:1 }] };
  mutator?.(manifest);
  const calls:string[] = [];
  const bucket = {
    async list(options: {prefix:string}) {
      calls.push(options.prefix); return {objects:options.prefix === prefix+"manifest-" ? [{key:prefix+"manifest-1798034721088.json",size:1000}] : []};
    },
    async get(k:string) { calls.push(k); if (k.endsWith(".json")) return {json:async()=>manifest};
      if(k===key)return {size:8,httpMetadata:{contentType:"image/jpeg"}, arrayBuffer:async()=>corrupt ? new Uint8Array(8).buffer:bytes};
      return null;
    },
    async head(k:string) {calls.push(k); return k===key? {size:8,httpMetadata:{contentType:"image/jpeg"}}:null;}
  } as unknown as R2Bucket;
  return {bucket,calls,key};
}
describe("Icecat owner-only staged previews",()=>{
  it("matches the exact product and validates the image integrity", async()=>{
    const {bucket}=await fixture();
    expect((await readIcecatPreview(bucket,identity)).map(x=>x.assetId)).toEqual(["123"]);
    expect(await readIcecatPreviewImage(bucket,identity,"cover")).toEqual({bytes,type:"image/jpeg",attribution:"Database Right data-sheet 2026 Icecat. All rights reserved."});
    expect(await readIcecatPreviewImage(bucket,{...identity,model:"wrong"},"123")).toBeNull();
  });
  it("rejects cross-product object keys and private assets",async()=>{
    for(const change of [(m:any)=>m.assets[0].private=true,(m:any)=>m.assets[0].key="platform/other.jpg",(m:any)=>m.mpn="wrong"]) {
      const {bucket,calls}=await fixture(change);
      expect(await readIcecatPreview(bucket,identity)).toEqual([]);
      expect(calls).not.toContain("platform/other.jpg");
    }
  });
  it("rejects traversal, nonmatching asset IDs and corrupted media",async()=>{
    const {bucket,calls}=await fixture(undefined,true);
    expect(await readIcecatPreviewImage(bucket,{brand:"../",model:"C11CJ67418"},"cover")).toBeNull();
    expect(calls).toEqual([]);
    expect(await readIcecatPreviewImage(bucket,identity,"../../platform/other")).toBeNull();
    expect(await readIcecatPreviewImage(bucket,identity,"999")).toBeNull();
    expect(await readIcecatPreviewImage(bucket,identity,"123")).toBeNull();
  });
});

it("keeps both preview endpoints behind the existing owner authentication", async () => {
  const { Hono } = await import("hono");
  const { platformAdminRouter } = await import("../src/modules/platform/admin.routes");
  const { globalErrorHandler } = await import("../src/security/error-handler");
  const app = new Hono();
  app.onError(globalErrorHandler as any);
  app.route("/api/platform/admin", platformAdminRouter);
  const { bucket, calls } = await fixture();
  for (const path of ["icecat-gallery", "icecat-gallery/cover"]) {
    const response = await app.request("https://store254.co.ke/api/platform/admin/comparisons/draft/"+path,
      {headers:{Origin:"https://store254.co.ke"}}, {MEDIA_BUCKET:bucket} as never);
    expect(response.status).toBe(401);
  }
  expect(calls).toEqual([]);
});
