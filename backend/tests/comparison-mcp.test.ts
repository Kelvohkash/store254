import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { readFileSync } from "node:fs";
import { callAgentTool } from "../src/modules/platform/comparison-agent.service";
import { comparisonsRouter } from "../src/modules/platform/comparisons.routes";
import { icecatFairUse, icecatLicense } from "../src/modules/platform/comparison-icecat-preview";
import { createDb } from "../src/db";
import { executeImageTakedown } from "../src/services/copyright-takedown.service";
import { handleComparisonMcp } from "../src/modules/platform/comparison-mcp";
import { comparisonOAuth } from "../src/modules/platform/comparison-oauth";
import { sign } from "hono/jwt";
import { vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ WorkerEntrypoint: class {} }));
import type { AppEnv } from "../src/types/context";

function makeDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  function prepare(sql: string, values: (string | number | null)[] = []) {
    const statement = {
      sql, values,
      bind(...args: (string | number | null)[]) { return prepare(sql, args); },
      async run() {
        const result = sqlite.prepare(sql).run(...values);
        return { success: true, meta: { changes: Number(result.changes) }, results: [] };
      },
      async all() { return { success: true, results: sqlite.prepare(sql).all(...values), meta: {} }; },
      async first<T>() { return sqlite.prepare(sql).get(...values) as T | undefined; },
      async raw() {
        const stmt = sqlite.prepare(sql);
        stmt.setReturnArrays(true);
        return stmt.all(...values);
      },
    };
    return statement;
  }
  const db = { prepare, async batch(statements: ReturnType<typeof prepare>[]) {
    sqlite.exec("BEGIN");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      sqlite.exec("COMMIT");
      return results;
    } catch (error) { sqlite.exec("ROLLBACK"); throw error; }
  } };
  return { sqlite, db: db as unknown as D1Database };
}

describe("Store254 comparison MCP", () => {
  const { sqlite, db } = makeDatabase();
  const app = new Hono<AppEnv>();
  app.post("/mcp", handleComparisonMcp);
  let sequence = 0;
  const rpc = async (method: string, params: Record<string, unknown> = {}) => {
    const response = await app.request("/mcp", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++sequence, method, params }) }, { DB: db });
    return await response.json() as any;
  };
  const offer = { sellerName: "Example", price: 12000, offerType: "ONLINE", coverage: "GLOBAL",
    productUrl: "https://example.com/product", condition: "NEW", delivery: "YES" };

  beforeAll(() => {
    for (const file of ["0018_product_price_comparisons.sql", "0019_comparison_catalog_filters.sql",
      "0020_comparison_offer_locations.sql", "0021_comparison_product_galleries.sql", "0022_comparison_offer_submissions.sql",
      "0023_comparison_agent_image_sources.sql", "0024_comparison_seller_sale_prices.sql", "0026_comparison_product_identity.sql", "0027_comparison_price_refresh.sql"]) {
      sqlite.exec(readFileSync(new URL("../drizzle/" + file, import.meta.url), "utf8"));
    }
  });
  afterAll(() => sqlite.close());

  it("attaches verified Icecat references without public bytes before publication and revokes on removal", async () => {
    const data = new Uint8Array([255, 216, 255, 224, 1, 2, 255, 217]);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)))
      .map(n => n.toString(16).padStart(2, "0")).join("");
    const prefix = "icecat-staging/v1/testbrand/ab-42/";
    const key = prefix + "123-" + hash.slice(0, 16) + ".jpg";
    const manifestKey = prefix + "manifest-1760000000000.json";
    const credit = "Database Right data-sheet 2026 Icecat. All rights reserved.";
    const manifest = { brand: "TestBrand", mpn: "AB-42", source: "Open Icecat", license: icecatLicense, fairUse: icecatFairUse,
      attribution: credit, disclaimer: "Content supplied as is without warranty.",
      state: "PRIVATE_STAGING_NOT_APPROVED_FOR_PUBLICATION",
      assets: [{ assetId: "123", key, sha256: hash, bytes: data.byteLength, type: "image/jpeg", main: true,
        private: false, sourcePath: "https://images.icecat.biz/img/fixture.jpg" }] };
    const meta = { size: data.byteLength, httpMetadata: { contentType: "image/jpeg" } };
    const revoked = new Set<string>();
    const bucket = {
      async put(k: string) { revoked.add(k); },
      async list(options: { prefix: string }) { return { objects: manifestKey.startsWith(options.prefix) ? [{ key: manifestKey, size: 1200 }] : [] }; },
      async head(k: string) { return k === key ? meta : revoked.has(k) ? { size: 7 } : null; },
      async get(k: string) { return k === manifestKey ? { async json() { return manifest; } }
        : k === key ? { ...meta, async arrayBuffer() { return data.buffer; } } : null; },
    } as unknown as R2Bucket;
    sqlite.exec(readFileSync(new URL("../drizzle/0011_lying_speed.sql", import.meta.url), "utf8").split("ALTER TABLE")[0]);
    const id = "icecat-fixture";
    const owned = "/api/media/platform/comparison-owned.jpg";
    sqlite.prepare("INSERT INTO comparison_products (id,title,slug,status,brand,model,image_url,image_urls,created_at,updated_at) values (?,?,?,'DRAFT',?,?,?,?,1,1)")
      .run(id, "Icecat fixture TestBrand AB-42", "icecat-fixture", "TestBrand", "AB-42", owned, JSON.stringify([owned]));
    const attach = { productId: id, brand: "testbrand", mpn: "ab-42", confirmDisplayRights: true };
    const dbObject = createDb(db);
    const attachCall = (raw: unknown, canPublish = true) => callAgentTool(dbObject, "attach_icecat_gallery", raw, canPublish, bucket);
    const denied = await rpc("tools/call", { name: "attach_icecat_gallery", arguments: attach });
    expect(denied.error.code).toBe(-32003);
    await expect(attachCall(attach, false)).rejects.toThrow("Publishing access");
    await expect(attachCall({ ...attach, mpn: "AB-43" })).rejects.toThrow("exact stored brand");
    await expect(attachCall({ ...attach, confirmDisplayRights: false })).rejects.toThrow();
    await expect(attachCall(attach)).resolves.toMatchObject({ imagesAdded: 1, imageCount: 2 });
    await expect(attachCall(attach)).resolves.toMatchObject({ imagesAdded: 0, imageCount: 2 });
    const row = sqlite.prepare("SELECT image_url, image_urls FROM comparison_products WHERE id=?").get(id) as any;
    const [, licensed] = JSON.parse(row.image_urls);
    expect(row.image_url).toBe(owned);
    const authorizedRead = await callAgentTool(dbObject, "get_product", { productId: id }, true, bucket) as any;
    expect(authorizedRead.product.imageUrls).toEqual([owned]);
    const publicApp = new Hono<AppEnv>();
    publicApp.route("/api/platform/comparisons", comparisonsRouter);
    const request = (path: string) => publicApp.request(path, {}, { DB: db, MEDIA_BUCKET: bucket });
    const friendly = "/api/platform/comparisons/icecat-image/icecat-fixture/icecat-fixture-photo-123";
    expect((await request(licensed)).status).toBe(404);
    expect((await request(friendly)).status).toBe(404);
    sqlite.prepare("UPDATE comparison_products SET status='PUBLISHED' WHERE id=?").run(id);
    const image = await request(licensed);
    expect(image.status).toBe(200);
    expect(image.headers.get("Cache-Control")).toBe("no-store");
    expect(image.headers.get("X-Robots-Tag")).toContain("noimageai");
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(data);
    expect((await request(licensed.replace(hash, "0".repeat(64)))).status).toBe(404);
    const friendlyImage = await request(friendly);
    expect(friendlyImage.status).toBe(200);
    expect(friendlyImage.headers.get("Content-Disposition")).toBe('inline; filename="icecat-fixture-photo-123.jpg"');
    expect(new Uint8Array(await friendlyImage.arrayBuffer())).toEqual(data);
    expect((await request(friendly.replace("fixture-photo", "wrong-photo"))).status).toBe(404);
    expect((await request(friendly.replace("photo-123", "photo-124"))).status).toBe(404);
    const detail = await (await request("/api/platform/comparisons/slug/icecat-fixture")).json() as any;
    expect(detail.data.icecatAttribution).toEqual([credit]);
    expect(JSON.parse(detail.data.imageUrls)).toEqual([owned, friendly]);
    const catalog = await (await request("/api/platform/comparisons")).json() as any;
    expect(JSON.parse(catalog.data.find((p: any) => p.id === id).imageUrls)).toEqual([owned]);
    sqlite.prepare("UPDATE comparison_products SET image_url=?, image_urls=? WHERE id=?").run(licensed, JSON.stringify([licensed]), id);
    const creditedCatalog = await (await request("/api/platform/comparisons?licensedPhotos=1")).json() as any;
    expect(creditedCatalog.data.find((p: any) => p.id === id).icecatCard).toEqual({ imageUrl: friendly, attribution: credit });
    const removed = await executeImageTakedown(dbObject, bucket, { reportedImageUrl: "https://store254.co.ke" + friendly });
    expect(removed.itemsUpdated).toBe(1);
    expect(removed.r2Deleted).toBe(false);
    expect((await request(licensed)).status).toBe(404);
    expect((await request(friendly)).status).toBe(404);
    await expect(attachCall(attach)).rejects.toThrow("No eligible Open Icecat gallery");
    sqlite.prepare("DELETE FROM comparison_products WHERE id=?").run(id);
  });

  it("runs exact owner-approved catalog batches without bypassing photo or seller requirements", async () => {
    const id = "batch-ailyons", title = "Ailyons Woofer 2.1 ELP2402K", slug = "batch-ailyons";
    const page = "https://ailyons.com/products/ailyons-21ch-elp2402k-multimedia-speaker-system";
    const cdn = "https://ueeshop.ly200-cdn.com/u_file/UPAZ/UPAZ343/2311/28/products/-1-7f51.png";
    const bytes = new Uint8Array([82,73,70,70,4,0,0,0,87,69,66,80]);
    const objects = new Map<string, any>();
    const bucket = {
      async head(key: string) { return objects.get(key) ?? null; },
      async put(key: string, _data: unknown, options: unknown) { objects.set(key, options); },
      async delete(key: string) { objects.delete(key); },
    } as unknown as R2Bucket;
    const fake = vi.fn(async (value: RequestInfo | URL) => {
      const url = new URL(String(value));
      if (url.href === page) return new Response('<html><div class="goods_img">' + new URL(cdn).pathname + '</div><h1 class="g_name">AILYONS ELP2402K Speaker</h1><div class="g_number">No.ELP2402K</div></html>');
      if (url.pathname === new URL(cdn).pathname && url.searchParams.get("x-oss-process")?.includes("h_720,w_720"))
        return new Response(bytes, { headers: { "Content-Type": "image/webp" } });
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fake);
    const dbObject = createDb(db);
    const run = (products: unknown[], publish = true) => callAgentTool(dbObject, "apply_verified_catalog_batch", {products}, publish, bucket) as Promise<any>;
    const item = { productId: id, expectedTitle: title, ailyons: { model: "ELP2402K", manufacturerPage: page, imageUrls: [cdn], confirmWrittenDisplayRights: true },
      offers: [offer], confirmPublish: true };
    sqlite.prepare("INSERT INTO comparison_products (id,title,slug,status,created_at,updated_at) values (?,?,?,'DRAFT',1,1)").run(id,title,slug);
    try {
      await expect(run([item], false)).rejects.toThrow("Publishing access");
      const denied = await rpc("tools/call", { name: "apply_verified_catalog_batch", arguments: {products:[item]} });
      expect(denied.error.code).toBe(-32003);
      const missingPhoto = await run([{productId:id,expectedTitle:title,offers:[offer],confirmPublish:true}]);
      expect(missingPhoto.results[0].outcome).toBe("BLOCKED");
      const bad = await run([{ ...item, expectedTitle:"Wrong model" }]);
      expect(bad.results[0].outcome).toBe("BLOCKED");
      const wrongHost = await run([{...item, ailyons:{...item.ailyons,imageUrls:["https://example.com/bad.webp"]}}]);
      expect(wrongHost.results[0].outcome).toBe("BLOCKED");
      const ready = await run([item]);
      expect(ready.results[0]).toMatchObject({outcome:"COMPLETE",images:{imagesAdded:1,imageCount:1},publication:{status:"PUBLISHED"}});
      const current = await callAgentTool(dbObject,"get_product",{productId:id},true,bucket) as any;
      expect(current.product.offers).toHaveLength(1);
      expect(current.product.imageSources[0]).toMatchObject({source:"AILYONS",licenseBasis:"WRITTEN_PERMISSION",rightsConfirmedByOwner:true,mpn:"ELP2402K"});
      const retry = await run([{productId:id,expectedTitle:title,ailyons:item.ailyons}]);
      expect(retry.results[0]).toMatchObject({outcome:"COMPLETE",images:{imagesAdded:0,imageCount:1}});
      const rejectedOffer = await run([{productId:id,expectedTitle:title,offers:[offer]}]);
      expect(rejectedOffer.results[0].outcome).toBe("BLOCKED");
      const path = current.product.imageUrls[0];
      const removed = await executeImageTakedown(dbObject,bucket,{reportedImageUrl:"https://store254.co.ke"+path});
      expect(removed.itemsUpdated).toBe(1);
      expect(removed.r2Deleted).toBe(true);
      const revoked = await run([{productId:id,expectedTitle:title,ailyons:item.ailyons}]);
      expect(revoked.results[0].outcome).toBe("BLOCKED");
    } finally {
      vi.unstubAllGlobals();
      sqlite.prepare("DELETE FROM comparison_offers WHERE product_id=?").run(id);
      sqlite.prepare("DELETE FROM comparison_products WHERE id=?").run(id);
    }
  });

  it("imports official Ailyons photo-ready drafts without fake prices or duplicate SKUs", async () => {
    const title = "AILYONS 32 Inch LST 3208W Smart TV", model = "LST3208W";
    const page = "https://ailyons.com/products/ailyons-32-inch-lst-3208w-smart-tv";
    const cdn = "https://ueeshop.ly200-cdn.com/u_file/UPAZ/UPAZ343/2402/23/products/-1-58f4.png";
    const bytes = new Uint8Array([82,73,70,70,4,0,0,0,87,69,66,80]);
    const bucket = { async head() { return null; }, async put() {} } as unknown as R2Bucket;
    vi.stubGlobal("fetch", vi.fn(async (value: RequestInfo | URL) => {
      const url = new URL(String(value));
      return url.href === page ? new Response('<html><div class="goods_img">'+new URL(cdn).pathname+'</div><h1 class="g_name">'+title+'</h1><div class="g_number">No.LST 3208W</div></html>')
        : new Response(bytes,{headers:{"Content-Type":"image/webp"}});
    }));
    const input={products:[{model,manufacturerTitle:title,manufacturerPage:page,imageUrls:[cdn],confirmWrittenDisplayRights:true}],confirmCreateDrafts:true};
    const run=(raw:unknown,canPublish=true)=>callAgentTool(createDb(db),"import_ailyons_catalog_drafts",raw,canPublish,bucket) as Promise<any>;
    let productId: string | undefined;
    try {
      await expect(run(input,false)).rejects.toThrow("Publisher");
      const created = await run(input);
      expect(created.results[0]).toMatchObject({outcome:"DRAFT_CREATED",imageCount:1});
      productId=created.results[0].productId;
      const detail=await callAgentTool(createDb(db),"get_product",{productId},true,bucket) as any;
      expect(detail.product).toMatchObject({status:"DRAFT",model:"LST3208W",imageCount:1,offers:[]});
      expect((await run(input)).results[0]).toMatchObject({outcome:"EXISTS",productId});
      expect((await run({...input,products:[{...input.products[0],model:"LET3208W",manufacturerTitle:"AILYONS 32 Inch LET 3208W LED TV"}]})).results[0].outcome).toBe("BLOCKED");
      await expect(callAgentTool(createDb(db),"publish_comparison_product",{productId,confirmPublish:true},true,bucket)).rejects.toThrow("at least one seller");
    } finally {
      vi.unstubAllGlobals();
      if(productId)sqlite.prepare("DELETE FROM comparison_products WHERE id=?").run(productId);
    }
  });

  it.each([403, 429])("stops both Ailyons batches after source HTTP %s, including CDN refusal", async (status) => {
    const id = "refusal-existing-1", id2 = "refusal-existing-2";
    const title = "Ailyons AX100 Speaker", title2 = "Ailyons AX200 Speaker";
    const page = "https://ailyons.com/products/ailyons-ax100-speaker";
    const cdn = "https://ueeshop.ly200-cdn.com/u_file/UPAZ/UPAZ343/2311/28/products/-1-7f51.png";
    const photo = {model:"AX100",manufacturerPage:page,imageUrls:[cdn],confirmWrittenDisplayRights:true};
    const photo2 = {...photo,model:"AX200",manufacturerPage:"https://ailyons.com/products/ailyons-ax200-speaker"};
    const put = vi.fn(async () => {});
    const bucket = {async head(){return null;},put} as unknown as R2Bucket;
    const dbObject = createDb(db);
    const insert = sqlite.prepare("INSERT INTO comparison_products (id,title,slug,status,created_at,updated_at) VALUES (?,?,?,'DRAFT',1,1)");
    try {
      for (const atCdn of [false,true]) {
        const fake = vi.fn(async (url: RequestInfo | URL) => {
          if (atCdn && String(url) === page) return new Response('<div class="goods_img">'+new URL(cdn).pathname+'</div><h1 class="g_name">AILYONS AX100 Speaker</h1><div class="g_number">No.AX100</div>');
          return new Response(null,{status,headers:{"Retry-After":"3600"}});
        });
        vi.stubGlobal("fetch",fake);
        const expected = [{outcome:"BLOCKED",sourceStatus:status,retryAfter:"3600"},{outcome:"DEFERRED",sourceStatus:status,retryAfter:"3600"}];
        const imported = await callAgentTool(dbObject,"import_ailyons_catalog_drafts",
          {products:[{...photo,manufacturerTitle:title},{...photo2,manufacturerTitle:title2}],confirmCreateDrafts:true},true,bucket) as any;
        expect(imported.results).toMatchObject(expected);
        expect(fake).toHaveBeenCalledTimes(atCdn?2:1);
        expect(put).not.toHaveBeenCalled();
        fake.mockClear();
        insert.run(id,title,id); insert.run(id2,title2,id2);
        const existing = await callAgentTool(dbObject,"apply_verified_catalog_batch",
          {products:[{productId:id,expectedTitle:title,ailyons:photo},{productId:id2,expectedTitle:title2,ailyons:photo2}]},true,bucket) as any;
        expect(existing.results).toMatchObject(expected);
        expect(fake).toHaveBeenCalledTimes(atCdn?2:1);
        expect(put).not.toHaveBeenCalled();
        sqlite.prepare("DELETE FROM comparison_products WHERE id IN (?,?)").run(id,id2);
      }
    } finally {
      vi.unstubAllGlobals();
      sqlite.prepare("DELETE FROM comparison_products WHERE id IN (?,?)").run(id,id2);
    }
  });

  it("attaches a private staged Ailyons gallery without fetching and checks its integrity", async () => {
    const id = "staged-ailyons", title = "Ailyons ELP3601K Speaker";
    const model = "ELP3601K", page = "https://ailyons.com/products/ailyons-elp3601k";
    const cdn = "https://ueeshop.ly200-cdn.com/u_file/UPAZ/UPAZ343/2409/18/products/3601-6573.png";
    const bytes = new Uint8Array([82,73,70,70,4,0,0,0,87,69,66,80]);
    const hash = async (data: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(data).buffer)),b=>b.toString(16).padStart(2,"0")).join("");
    const asset = {model,manufacturerTitle:title,manufacturerPage:page,sourceUrl:cdn,position:1,fileName:"ailyons-elp3601k-photo-1.webp",
      bytes:bytes.length,sha256:await hash(bytes),contentType:"image/webp",licenseBasis:"WRITTEN_PERMISSION",rightsConfirmedByOwner:true,dataBase64:btoa(String.fromCharCode(...bytes))};
    const objects = new Map<string,Uint8Array>(), uploaded = new Map<string,Uint8Array>();
    async function stage(a: typeof asset) {
      const raw = new TextEncoder().encode(JSON.stringify({version:1,source:"AILYONS",state:"PRIVATE_STAGING_NOT_APPROVED_FOR_PUBLICATION",assets:[a]}));
      const key = "manufacturer-staging/v1/ailyons/batch-" + await hash(raw) + ".json";
      objects.set(key,raw); return key;
    }
    const key = await stage(asset);
    const bucket = {async head(k:string){return uploaded.has(k)?{}:null;},
      async get(k:string){const raw=objects.get(k);return raw?{size:raw.byteLength,arrayBuffer:async()=>new Uint8Array(raw).buffer}:null;},
      async put(k:string,data:Uint8Array){uploaded.set(k,data);}} as unknown as R2Bucket;
    const fetcher=vi.fn(async()=>{throw Error("Network must not be used for staged images")});
    vi.stubGlobal("fetch",fetcher);
    const dbObject=createDb(db);
    const run=(stagedArchiveKey:string, imageUrls=[cdn], publish=true)=>callAgentTool(dbObject,"apply_verified_catalog_batch",
      {products:[{productId:id,expectedTitle:title,ailyons:{model,manufacturerPage:page,imageUrls,confirmWrittenDisplayRights:true,stagedArchiveKey}}]},publish,bucket) as Promise<any>;
    sqlite.prepare("INSERT INTO comparison_products (id,title,slug,status,created_at,updated_at) VALUES (?,?,?,'DRAFT',1,1)").run(id,title,id);
    try {
      await expect(run(key,[cdn],false)).rejects.toThrow("Publishing access");
      expect((await run(await stage({...asset,model:"ELP3602K"}))).results[0].outcome).toBe("BLOCKED");
      expect((await run(await stage({...asset,sha256:"0".repeat(64)}))).results[0].outcome).toBe("BLOCKED");
      expect((await run(key,[cdn.replace("3601-6573","different")])).results[0].outcome).toBe("BLOCKED");
      expect(uploaded.size).toBe(0);
      const revokedKey="manufacturer-revoked/v1/ailyons/"+await hash(new TextEncoder().encode(cdn));
      uploaded.set(revokedKey,bytes);
      expect((await run(key)).results[0].outcome).toBe("BLOCKED"); uploaded.delete(revokedKey);
      expect((await run(key)).results[0]).toMatchObject({outcome:"COMPLETE",images:{imageCount:1,imagesAdded:1}});
      const detail=await callAgentTool(dbObject,"get_product",{productId:id},true,bucket) as any;
      expect(detail.product.imageSources[0]).toMatchObject({source:"AILYONS",mpn:model,sourceUrl:cdn,licenseBasis:"WRITTEN_PERMISSION",rightsConfirmedByOwner:true});
      expect(fetcher).not.toHaveBeenCalled();
      expect((await run(key)).results[0]).toMatchObject({outcome:"COMPLETE",images:{imageCount:1,imagesAdded:0}});
    } finally {
      vi.unstubAllGlobals();
      sqlite.prepare("DELETE FROM comparison_products WHERE id=?").run(id);
    }
  });

  it("advertises tools and creates image-free drafts", async () => {
    const init = await rpc("initialize", { protocolVersion: "2025-11-25" });
    expect(init.result.protocolVersion).toBe("2025-11-25");
    const list = await rpc("tools/list");
    expect(list.result.tools.map((t: { name: string }) => t.name)).toContain("create_product_drafts");
    expect(list.result.tools.find((t: { name: string }) => t.name === "search_products").annotations.readOnlyHint).toBe(true);
    expect(list.result.tools.find((t: { name: string }) => t.name === "create_product_drafts").annotations.readOnlyHint).toBe(false);
    const created = await rpc("tools/call", { name: "create_product_drafts", arguments: {
      products: [{ title: "Example 32 inch", description: "A 32 inch television.", offers: [offer] }],
    } });
    expect(created.result.structuredContent.results[0].outcome).toBe("DRAFT_CREATED");
    const row = sqlite.prepare("SELECT id, status, image_url, image_urls FROM comparison_products").get() as any;
    expect(row).toMatchObject({ status: "DRAFT", image_url: null });
    expect(JSON.parse(row.image_urls)).toEqual([]);
    const found = await rpc("tools/call", { name: "search_products", arguments: { query: "Example" } });
    expect(found.result.structuredContent.products[0].id).toBe(row.id);
    const updated = await rpc("tools/call", { name: "update_product_draft", arguments: { productId: row.id, description: "Updated description." } });
    expect(updated.result.structuredContent.status).toBe("DRAFT");
    const prompt = await rpc("prompts/get", { name: "research_products", arguments: { products: "Example 32 inch" } });
    expect(prompt.result.messages[0].content.text).toContain("Never invent facts");
  });

  it("rejects images and keeps published-product prices pending", async () => {
    const bad = await rpc("tools/call", { name: "create_product_drafts", arguments: {
      products: [{ title: "Other", description: "Example", offers: [offer], imageUrls: ["https://example.com/image"] }],
    } });
    expect(bad.result.isError).toBe(true);
    const row = sqlite.prepare("SELECT id FROM comparison_products LIMIT 1").get() as { id: string };
    sqlite.prepare("UPDATE comparison_products SET status = 'PUBLISHED' WHERE id = ?").run(row.id);
    const submitted = await rpc("tools/call", { name: "submit_seller_prices", arguments: {
      productId: row.id, contactEmail: "review@example.com", offers: [{ ...offer, sellerName: "Another listing" }],
    } });
    expect(submitted.result.structuredContent.status).toBe("PENDING");
    const status = await rpc("tools/call", { name: "get_review_status", arguments: {
      submissionId: submitted.result.structuredContent.submissionIds[0],
    } });
    expect(status.result.structuredContent.submission.status).toBe("PENDING");
    expect(sqlite.prepare("SELECT count(*) AS count FROM comparison_offers").get()).toEqual({ count: 1 });
    const repeated = await rpc("tools/call", { name: "submit_seller_prices", arguments: {
      productId: row.id, contactEmail: "review@example.com",
      offers: [{ ...offer, sellerName: "Another listing", productUrl: offer.productUrl + "?utm_medium=test#tracking" }],
    } });
    expect(repeated.result.structuredContent).toEqual({status:"NO_NEW_OFFERS", submissionIds: [], skipped: 1});
  });

  it("appends verified sellers to a draft, skips retries, and does not replace other offers", async () => {
    const offers = Array.from({ length: 10 }, (_, i) => ({ ...offer, sellerName: "Shop " + i, productUrl: "https://example.com/tv/" + i }));
    const created = await rpc("tools/call", { name: "create_product_drafts", arguments: {
      products: [{ title: "Ten-seller fixture", description: "Draft fixture", offers }],
    } });
    const productId = created.result.structuredContent.results[0].productId;
    const extra = { ...offer, sellerName: "Fixture extra", productUrl: "https://example.co.ke/item?sku=7",
      originalPrice: 15000, originalPriceCheckedOn: new Date().toISOString().slice(0, 10) };
    const append = (values: unknown[]) => rpc("tools/call", { name: "add_draft_seller_offers", arguments: { productId, offers: values } });
    expect((await append([extra, ...offers])).result.structuredContent).toMatchObject({ skipped: 10, addedOfferIds: [expect.any(String)] });
    expect((await append([{ ...extra, productUrl: extra.productUrl + "&utm_campaign=test#id" }])).result.structuredContent)
      .toMatchObject({ skipped: 1, addedOfferIds: [] });
    const details = await rpc("tools/call", { name: "get_product", arguments: { productId } });
    expect(details.result.structuredContent.product.offers).toHaveLength(11);
    expect(details.result.structuredContent.product.offers.at(-1)).toMatchObject({
      sellerName: extra.sellerName, price: extra.price, originalPrice: 15000, originalPriceCheckedOn: extra.originalPriceCheckedOn,
    });
    expect(details.result.structuredContent.product.status).toBe("DRAFT");
  });
});

describe("Store254 remote MCP connection", () => {
  const origin = "https://store254.co.ke";
  const authorize = origin + "/api/platform/agent-oauth/authorize";
  const tokenEndpoint = origin + "/api/platform/agent-oauth/token";
  const endpoint = origin + "/api/platform/mcp";
  const adminSecret = "test-only-store254-platform-admin-signing-secret";
  const { sqlite, db } = makeDatabase();
  const memory = new Map<string, { value: string; metadata?: unknown }>();
  const kv = {
    async get(key: string, options?: string | { type?: string }) {
      const value = memory.get(key)?.value ?? null;
      return value !== null && (options === "json" || (typeof options === "object" && options?.type === "json"))
        ? JSON.parse(value) : value;
    },
    async getWithMetadata(key: string, options?: string | { type?: string }) {
      const entry = memory.get(key);
      const value = entry?.value ?? null;
      return { value: value !== null && (options === "json" || (typeof options === "object" && options?.type === "json"))
        ? JSON.parse(value) : value, metadata: entry?.metadata ?? null };
    },
    async put(key: string, value: string, options?: { metadata?: unknown }) {
      memory.set(key, { value, metadata: options?.metadata });
    },
    async delete(key: string) { memory.delete(key); },
    async list(options?: { prefix?: string }) {
      return { list_complete: true, keys: [...memory].filter(([key]) => key.startsWith(options?.prefix ?? ""))
        .map(([name, record]) => ({ name, metadata: record.metadata })) };
    },
  } as unknown as KVNamespace;
  const env = { DB: db, OAUTH_KV: kv, PLATFORM_ADMIN_JWT_SECRET: adminSecret };
  const ctx = { waitUntil(p: Promise<unknown>) { void p.catch(() => undefined); }, passThroughOnException() {}, props: {} };
  const send = (url: string, init?: RequestInit) =>
    comparisonOAuth.fetch(new Request(url, init), env, ctx as unknown as Parameters<typeof comparisonOAuth.fetch>[2]);
  const mcp = (method: string, bearer?: string, params?: Record<string, unknown>) => send(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream",
      ...(bearer ? { Authorization: "Bearer " + bearer } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const oauthForm = (body: Record<string, string>, cookie?: string) => ({
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
    body: new URLSearchParams(body),
  });
  beforeAll(() => {
    for (const file of ["0018_product_price_comparisons.sql", "0019_comparison_catalog_filters.sql",
      "0020_comparison_offer_locations.sql", "0021_comparison_product_galleries.sql", "0022_comparison_offer_submissions.sql",
      "0023_comparison_agent_image_sources.sql", "0024_comparison_seller_sale_prices.sql", "0026_comparison_product_identity.sql", "0027_comparison_price_refresh.sql"]) {
      sqlite.exec(readFileSync(new URL("../drizzle/" + file, import.meta.url), "utf8"));
    }
  });
  afterAll(() => sqlite.close());

  it.each([false, true])("exchanges and revokes an OAuth connection (publishing=%s)", async (publisher) => {
    const missing = await mcp("initialize");
    expect(missing.status).toBe(401);
    expect(missing.headers.get("WWW-Authenticate")).toContain("resource_metadata");
    const discovery = await send(origin + "/.well-known/oauth-protected-resource/api/platform/mcp");
    expect(await discovery.json()).toMatchObject({ resource: endpoint, authorization_servers: [origin] });
    const as = await send(origin + "/.well-known/oauth-authorization-server");
    expect(await as.json()).toMatchObject({ authorization_endpoint: authorize, token_endpoint: tokenEndpoint });

    const redirectUri = "https://client.example/oauth/callback";
    const register = await send(origin + "/api/platform/agent-oauth/register", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: "Test agent", redirect_uris: [redirectUri], token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }),
    });
    expect(register.status).toBe(201);
    const client = await register.json() as { client_id: string };
    const verifier = "test-verifier-for-store254-only-12345678901234567890";
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const query = new URLSearchParams({ client_id: client.client_id, redirect_uri: redirectUri, response_type: "code",
      scope: "store254:comparisons:draft offline_access" + (publisher ? " store254:comparisons:publish" : ""),
      state: "test-state", resource: endpoint,
      code_challenge: challenge, code_challenge_method: "S256" });
    const signedOut = await send(authorize + "?" + query);
    expect(await signedOut.text()).toContain("Continue on Store254");
    const now = Math.floor(Date.now() / 1000);
    const admin = await sign({ sub: "super-admin", role: "SUPER_ADMIN", iss: "store254-platform",
      aud: "store254-platform-admin", iat: now, exp: now + 300 }, adminSecret, "HS256");
    const adminCookie = "__Host-store254_admin_session=" + admin;
    if (publisher) {
      const firstConsent = await send(authorize + "?" + query, { headers: { Cookie: adminCookie } });
      const firstHandle = (await firstConsent.text()).match(/name="handle" value="([^"]+)"/)?.[1];
      expect(firstHandle).toBeTruthy();
      const firstCookie = firstConsent.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
      const noConsent = await send(authorize, oauthForm({ handle: firstHandle!, decision: "approve" }, adminCookie + "; " + firstCookie));
      expect(noConsent.status).toBe(400);
      expect(await noConsent.text()).toContain("Publishing access was not approved");
    }
    const consent = await send(authorize + "?" + query, { headers: { Cookie: adminCookie } });
    expect(consent.status).toBe(200);
    const content = await consent.text();
    expect(content).toContain("Test agent");
    expect(content).toContain("client.example");
    const handle = content.match(/name="handle" value="([^"]+)"/)?.[1];
    const cookie = consent.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
    expect(handle).toBeTruthy();
    expect(cookie).toContain("__Host-store254-agent-");
    if (publisher) expect(content).toContain('name="allowPublishing"');
    else expect(content).not.toContain('name="allowPublishing"');
    const approval = await send(authorize, oauthForm({ handle: handle!, decision: "approve",
      ...(publisher ? { allowPublishing: "yes" } : {}) }, adminCookie + "; " + cookie));
    expect(approval.status).toBe(303);
    const redirect = new URL(approval.headers.get("Location")!);
    expect(redirect.origin + redirect.pathname).toBe(redirectUri);
    expect(redirect.searchParams.get("state")).toBe("test-state");
    const exchange = await send(tokenEndpoint, oauthForm({ client_id: client.client_id, grant_type: "authorization_code",
      redirect_uri: redirectUri, resource: endpoint, code_verifier: verifier, code: redirect.searchParams.get("code")! }));
    expect(exchange.status).toBe(200);
    const { access_token, refresh_token } = await exchange.json() as { access_token: string; refresh_token: string };
    expect(refresh_token).toBeTruthy();
    const tools = await (await mcp("tools/list", access_token)).json() as { result: { tools: { name: string }[] } };
    expect(tools.result.tools.map(t => t.name)).toContain("create_product_drafts");
    expect(tools.result.tools.some(t => t.name === "publish_comparison_product")).toBe(publisher);
    expect(tools.result.tools.some(t => t.name === "add_draft_images")).toBe(publisher);
    const title = publisher ? "Remote Publisher TV" : "Remote Draft TV";
    const draftResponse = await mcp("tools/call", access_token, { name: "create_product_drafts", arguments: {
      products: [{ title, description: "Synthetic test only",
        offers: [{ sellerName: "Example", price: 12000, offerType: "ONLINE", coverage: "GLOBAL",
          productUrl: "https://example.com/tv" }] }],
    } });
    const draft = await draftResponse.json() as any;
    expect(draft).toMatchObject({ result: { structuredContent: { results: [{ outcome: "DRAFT_CREATED" }] } } });
    const productId = draft.result.structuredContent.results[0].productId;
    const data = () => sqlite.prepare("SELECT title, status, image_urls, agent_image_sources FROM comparison_products WHERE id=?").get(productId);
    expect(data()).toMatchObject({ title, status: "DRAFT" });
    const call = async (name: string, args: Record<string, unknown>) =>
      await (await mcp("tools/call", access_token, { name, arguments: { productId, ...args } })).json() as any;
    const asset = { imageUrl: "https://images.samsung.com/fixture.png",
      manufacturerPage: "https://www.samsung.com/fixture",
      rightsUrl: "https://www.samsung.com/fixture-use", licenseBasis: "MANUFACTURER_REUSE_TERMS" };
    if (!publisher) {
      expect((await call("add_draft_images",{images:[asset]})).error.code).toBe(-32003);
      expect((await call("publish_comparison_product",{confirmPublish:true})).error.code).toBe(-32003);
      expect(data()).toMatchObject({status:"DRAFT", image_urls:"[]"});
    } else {
      expect((await call("add_draft_images",{images:[{...asset,imageUrl:"https://samsung.com.example.net/fixture.png"}]})).result.isError).toBe(true);
      sqlite.prepare("UPDATE comparison_products SET image_url='/api/media/platform/comparison-owned.webp', image_urls=? WHERE id=?")
        .run(JSON.stringify(["/api/media/platform/comparison-owned.webp"]), productId);
      expect((await call("add_draft_images",{images:[asset,{...asset,imageUrl:"https://images.samsung.com/back.png"}]})).result.structuredContent)
        .toMatchObject({ status:"DRAFT", imagesAdded:2, imageCount:3 });
      expect((await call("add_draft_images",{images:[asset]})).result.structuredContent).toMatchObject({ imagesAdded:0, imageCount:3 });
      expect(data()).toMatchObject({status:"DRAFT",image_urls:JSON.stringify(["/api/media/platform/comparison-owned.webp",asset.imageUrl,"https://images.samsung.com/back.png"])});
      expect((await call("publish_comparison_product",{})).result.isError).toBe(true);
      sqlite.prepare("INSERT INTO comparison_products (id,title,slug,created_at,updated_at) VALUES (?,?,?,?,?)")
        .run("empty-fixture","Empty","empty-fixture",1,1);
      expect((await call("publish_comparison_product",{productId:"empty-fixture",confirmPublish:true})).result.isError).toBe(true);
      expect((await call("publish_comparison_product",{confirmPublish:true})).result.structuredContent).toMatchObject({status:"PUBLISHED"});
      expect((await call("publish_comparison_product",{confirmPublish:true})).result.structuredContent).toMatchObject({alreadyPublished:true});
      expect(data()).toMatchObject({status:"PUBLISHED"});
    }
    const connections = origin + "/api/platform/agent-oauth/connections";
    const listing = await send(connections, { headers: { Cookie: adminCookie } });
    const grant = (await listing.text()).match(/name="grant" value="([^"]+)"/)?.[1];
    expect(grant).toBeTruthy();
    const revoke = await send(connections, oauthForm({ grant: grant! }, adminCookie));
    expect(revoke.status).toBe(303);
    expect((await mcp("tools/list", access_token)).status).toBe(401);
  });
});
