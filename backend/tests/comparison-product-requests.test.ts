import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { Hono } from "hono";
import { searchStaticTowns,findStaticNeighborsForLocation } from "../src/modules/platform/kenya-static-data";
import { sign } from "hono/jwt";
import { afterEach, describe, expect, it } from "vitest";
import { comparisonsRouter } from "../src/modules/platform/comparisons.routes";
import { platformAdminRouter } from "../src/modules/platform/admin.routes";
import { globalErrorHandler } from "../src/security/error-handler";
import type { AppEnv } from "../src/types/context";

const publicPath = "/api/platform/comparisons";
const adminPath = "/api/platform/admin/comparison-product-requests";
const origin = "https://store254.co.ke";
const secret = "fixture-only-comparison-product-admin-signing-key";
const fixture = {
  title: "Example phone 128GB", brand: "Example", model: "E-01", variant: "128 GB",
  category: "Phones", sellerName: "Example retailer", price: 16400, condition: "NEW", delivery: "YES",
  productUrl: "https://example.test/phone?variant=128&utm_source=source#heading", phone: "+254712345678",
  location: "Nairobi CBD", contactEmail: "seller@example.test",
};
let fixtureIp = 0;
const databases: DatabaseSync[] = [];
afterEach(() => { for (const db of databases.splice(0)) db.close(); });

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  databases.push(sqlite);
  const migrations = new URL("../drizzle/", import.meta.url);
  for (const file of readdirSync(migrations).filter(file => /^\d{4}_.*\.sql$/.test(file)).sort()) {
    sqlite.exec(readFileSync(new URL(file, migrations), "utf8"));
  }
  let maxBinds = 0;
  function prepare(stmt: string, values: (string | number | null)[] = []) {
    const run = (method: "all" | "run", arrays = false) => {
      if (values.length > 100) throw new Error("D1 parameter limit exceeded");
      maxBinds = Math.max(maxBinds, values.length);
      const query = sqlite.prepare(stmt);
      if (arrays) query.setReturnArrays(true);
      return query[method](...values);
    };
    return {
      bind(...items: (string | number | null)[]) { return prepare(stmt, items); },
      async raw() { return run("all", true); },
      async all() { return { success: true, results: run("all"), meta: {} }; },
      async run() { return { success: true, meta: { changes: Number((run("run") as {changes:number}).changes) } }; },
    };
  }
  async function batch(statements: ReturnType<typeof prepare>[]) {
    sqlite.exec("BEGIN");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.all());
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  }
  const env = { DB: { prepare, batch } as unknown as D1Database, PLATFORM_ADMIN_JWT_SECRET: secret };
  const app = new Hono<AppEnv>();
  app.onError(globalErrorHandler);
  app.route(publicPath, comparisonsRouter);
  app.route("/api/platform/admin", platformAdminRouter);
  const token = await sign({ role: "SUPER_ADMIN", iss: "store254-platform", aud: "store254-platform-admin",
    sub: "test-admin", exp: Math.floor(Date.now() / 1000) + 60 }, secret, "HS256");
  function req(path: string, body?: unknown, options: { admin?: boolean; ip?: string; method?: string } = {}) {
    const headers = new Headers({ Origin: origin, "CF-Connecting-IP": options.ip ?? "fixture-" + (++fixtureIp) });
    if (options.admin) headers.set("Cookie", "__Host-store254_admin_session=" + token);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return app.request(origin + path, { method: options.method ?? (body === undefined ? "GET" : "POST"), headers,
      ...(body === undefined ? {} : {body: JSON.stringify(body)}) }, env);
  }
  return { sqlite, req, getMaxBinds: () => maxBinds };
}

describe("Store254 comparison product requests", () => {
  it("stores once across canonical retries, keeps contacts private, and never creates a product by itself", async () => {
    const { sqlite, req } = await setup();
    const received = await req(publicPath + "/product-requests", fixture);
    expect(received.status).toBe(201);
    expect(received.headers.get("cache-control")).toBe("no-store");
    const original = await received.json() as any;
    expect(original).toEqual({ success: true, data: { id: expect.any(String), status: "PENDING" } });
    const retry = await req(publicPath + "/product-requests", {
      ...fixture, sellerName: "EXAMPLE RETAILER", title: "Editorial wording variation", productUrl: "https://example.test/phone?variant=128&fbclid=x",
    });
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ success: true, data: { id: original.data.id, status: "RECEIVED", duplicate: true } });
    expect(sqlite.prepare("SELECT count(*) AS count FROM comparison_product_requests").get()).toEqual({ count: 1 });
    expect(sqlite.prepare("SELECT count(*) AS count FROM comparison_products").get()).toEqual({ count: 0 });
    const publicCatalog = await req(publicPath);
    expect(publicCatalog.status).toBe(200);
    expect(await publicCatalog.text()).not.toContain(fixture.contactEmail);
    expect((await req(adminPath)).status).toBe(401);
    expect((await req(adminPath + "/" + original.data.id + "/review", { decision:"REJECT" })).status).toBe(401);
    const admin = await req(adminPath, undefined, { admin: true });
    expect(admin.status).toBe(200);
    expect(admin.headers.get("cache-control")).toBe("no-store");
    expect(await admin.json()).toMatchObject({ success: true, data: [{ id: original.data.id, phone: fixture.phone,
      contactEmail: fixture.contactEmail, productUrl: "https://example.test/phone?variant=128", status: "PENDING" }] });
  });

  it("validates, limits abusive requests, and also accepts a seller without an online link", async () => {
    const { req } = await setup();
    let validationCase = 0;
    for (const patch of [{ price: 0 }, { price: 10.2 }, { contactEmail: "invalid" },
      { productUrl: undefined, phone: undefined }, { productUrl: "javascript:alert(1)" }, { productUrl:"https://user:password@example.test/phone" }, { publish: true }]) {
      expect((await req(publicPath + "/product-requests", { ...fixture, contactEmail: "validate-" + (++validationCase) + "@example.test", ...patch })).status).toBe(400);
    }
    const noUrl = { ...fixture, productUrl: undefined, contactEmail:"offline-fixture@example.test" };
    expect((await req(publicPath + "/product-requests", noUrl)).status).toBe(201);
    for (let i = 0; i < 6; i++) {
      const result = await req(publicPath + "/product-requests",
        { ...fixture, price: i + 1, contactEmail:"rate-fixture@example.test" }, { ip: "rate-test" });
      expect(result.status).toBe(i === 5 ? 429 : 201);
    }
  });

  it("lets Super Admin link a request to a chosen draft or reject it without publishing seller details", async () => {
    const { sqlite, req } = await setup();
    const reviewFixture = { ...fixture, contactEmail:"review-fixture@example.test" };
    const { data } = await (await req(publicPath + "/product-requests", reviewFixture)).json() as any;
    const reviewPath = adminPath + "/" + data.id + "/review";
    const admin = { admin:true };
    const insert = sqlite.prepare("INSERT INTO comparison_products (id,title,status,created_at,updated_at) VALUES (?, ?, ?, 1, 1)");
    insert.run("archived", "Archived phone", "ARCHIVED");
    insert.run("draft", "Example E-01 128GB", "DRAFT");
    expect((await req(reviewPath, { decision:"APPROVE" }, admin)).status).toBe(400);
    expect((await req(reviewPath, { decision:"APPROVE", productId:"archived" }, admin)).status).toBe(409);
    expect((await req(reviewPath, { decision:"APPROVE", productId:"unknown" }, admin)).status).toBe(409);
    const approved = { decision:"APPROVE", productId:"draft" };
    expect(await (await req(reviewPath, approved, admin)).json()).toEqual({
      success:true, data:{ id:data.id, status:"APPROVED", productId:"draft" },
    });
    expect((await req(reviewPath, approved, admin)).status).toBe(200);
    expect((await req(reviewPath, { decision:"REJECT" }, admin)).status).toBe(409);
    expect(sqlite.prepare("SELECT status FROM comparison_products WHERE id='draft'").get()).toEqual({ status:"DRAFT" });
    expect(sqlite.prepare("SELECT count(*) AS count FROM comparison_offers").get()).toEqual({ count:0 });
    const negative = await (await req(publicPath + "/product-requests", { ...reviewFixture, price:16000 })).json() as any;
    expect(await (await req(adminPath + "/" + negative.data.id + "/review", { decision:"REJECT" }, admin)).json())
      .toEqual({ success:true, data:{ id:negative.data.id, status:"REJECTED", productId:null } });
    expect(await (await req(adminPath, undefined, admin)).json()).toEqual({ success:true, data:[] });
  });
});

describe("Store254 comparison pagination", () => {
  it("preserves the legacy shape and traverses more than 100 published products in stable order", async () => {
    const { sqlite, req, getMaxBinds } = await setup();
    const insert = sqlite.prepare("INSERT INTO comparison_products (id,title,status,created_at,updated_at) VALUES (?,?,?,1,1)");
    const offer = sqlite.prepare("INSERT INTO comparison_offers (id,product_id,seller_name,price,offer_type,created_at,updated_at) VALUES (?, ?, 'Test Seller', 100, 'ONLINE', 1, 1)");
    for (let i = 0; i < 103; i++) {
      const id = "p" + String(i).padStart(3,"0");
      insert.run(id, "Test Product " + i, "PUBLISHED");
      offer.run("offer-" + id, id);
    }
    insert.run("private", "Private draft", "DRAFT");
    const legacyResp = await req(publicPath);
    expect(legacyResp.status).toBe(200);
    const legacy = await legacyResp.json() as any;
    expect(Object.keys(legacy).sort()).toEqual(["categories", "data", "success"]);
    expect(legacy.data).toHaveLength(100);
    const seen: string[] = [];
    for (const page of [1,2,3,4]) {
      const response = await req(publicPath + "?page=" + page + "&limit=50");
      expect(response.status).toBe(200);
      const body = await response.json() as any;
      expect(body.pagination).toEqual({ page, limit:50, hasMore:page < 3 });
      expect(body.data.every((product: any) => product.offers.length === 1 && product.offers[0].productId === product.id)).toBe(true);
      seen.push(...body.data.map((product: any) => product.id));
    }
    expect(seen).toEqual(Array.from({length:103},(_, i) => "p" + String(i).padStart(3,"0")));
    expect(getMaxBinds()).toBeLessThanOrEqual(50);
    expect((await req(publicPath + "?page=1&limit=51")).status).toBe(400);
    expect((await req(publicPath + "?page=0")).status).toBe(400);
  });
});



describe("Store254 comparison product identity", () => {
  const admin = { admin: true };
  const productPath = "/api/platform/admin/comparisons";
  const payload = { title: "Example AX-10 comparison", brand: "Example", model: "AX-10", variant: "128 GB" };
  const mcpOffer = { sellerName: "Fixture Store", price: 15000, offerType: "ONLINE", coverage:"GLOBAL", productUrl:"https://example.test/model" };
  const callCreate = async (req: Awaited<ReturnType<typeof setup>>["req"], draft: Record<string, unknown>) => {
    const response = await req(productPath + "/../mcp", {
      jsonrpc:"2.0", id:1, method:"tools/call", params:{ name:"create_product_drafts", arguments:{ products:[{
        description:"Verified phone draft", offers:[mcpOffer], ...draft,
      }] } },
    }, admin);
    expect(response.status).toBe(200);
    const json = await response.json() as any;
    expect(json.result.isError).not.toBe(true);
    return json.result.structuredContent.results[0];
  };

  it("deduplicates explicit identities across admin and MCP without conflating variants", async () => {
    const { req, sqlite } = await setup();
    const created = await req(productPath, payload, admin);
    expect(created.status).toBe(201);
    const { data: initial } = await created.json() as any;
    expect(initial).toMatchObject({ brand:"Example", model:"AX-10", variant:"128 GB", status:"DRAFT" });
    expect(initial).not.toHaveProperty("canonicalKey");
    const duplicate = await req(productPath, { ...payload, title:"Different editorial title", brand:" EXAMPLE ", variant:"128  GB" }, admin);
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ error:{ code:"DUPLICATE_COMPARISON_PRODUCT" }, data:{ product:{ id:initial.id } } });
    const duplicateViaMcp = await callCreate(req,{ ...payload, model:"ax-10", title:"AX-10 different seller title" });
    expect(duplicateViaMcp).toMatchObject({ outcome:"EXISTS", product:{ id:initial.id } });
    const newVariant = await callCreate(req,{ ...payload, variant:"256 GB" });
    expect(newVariant).toMatchObject({ outcome:"DRAFT_CREATED" });
    const newerVariant = await req(productPath,{ ...payload, model:"AX-10A" },admin);
    expect(newerVariant.status).toBe(201);
    const rejected = await req(productPath,{ title:"Partial identity", brand:"Example" },admin);
    expect(rejected.status).toBe(400);
    const unknown = await req(productPath,{ title:"example    AX-10 comparison" },admin);
    expect(unknown.status).toBe(409);
    const updated = await req(productPath + "/" + initial.id, {
      title:payload.title, status:"PUBLISHED", offers:[mcpOffer],
    },{ ...admin, method:"PATCH" });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ data:{ brand:"Example", model:"AX-10", variant:"128 GB", status:"PUBLISHED" } });
    expect(sqlite.prepare("SELECT COUNT(*) AS count FROM comparison_products").get()).toEqual({ count:3 });
    const publicCatalog = await (await req(publicPath)).json() as any;
    expect(publicCatalog.data[0]).toMatchObject({ brand:"Example", model:"AX-10", variant:"128 GB" });
    expect(publicCatalog.data[0]).not.toHaveProperty("canonicalKey");
  });

  it("guards at the database, retains old duplicate titles, and does not lock existing edits", async () => {
    const sqlite = new DatabaseSync(":memory:");
    databases.push(sqlite);
    const migrations = new URL("../drizzle/", import.meta.url);
    for (const file of readdirSync(migrations).filter(file => /^\d{4}_.*\.sql$/.test(file) && !file.startsWith("0026")).sort()) {
      sqlite.exec(readFileSync(new URL(file, migrations), "utf8"));
    }
    const insert = sqlite.prepare("INSERT INTO comparison_products (id,title,created_at,updated_at) VALUES (?,?,1,1)");
    insert.run("legacy-a", "Legacy  Phone");
    insert.run("legacy-b", "legacy PHONE");
    sqlite.exec(readFileSync(new URL("0026_comparison_product_identity.sql", migrations), "utf8"));
    expect(() => sqlite.prepare("UPDATE comparison_products SET title = ?, description = ? WHERE id = ?")
      .run("Legacy  Phone", "Updated safely", "legacy-a")).not.toThrow();
    expect(() => insert.run("new-unknown", " LEGACY PHONE ")).toThrow("STORE254_DUPLICATE_COMPARISON_TITLE");
    expect(sqlite.prepare("SELECT COUNT(*) AS count FROM comparison_products").get()).toEqual({ count:2 });
  });
});

describe("reviewed seller locations",()=>{
  it("validates selected mapped place, publishes no location until review, and exposes only matching area coordinates", async()=>{
    const {sqlite,req}=await setup();
    // Minimal fixtures for actual public DB joins. No production records involved.
    sqlite.exec(`INSERT INTO kenya_counties(id,code,name,slug,centroid_lat,centroid_lng) VALUES
      ('county-047',47,'Nairobi','nairobi',-1.28,36.82),('county-001',1,'Mombasa','mombasa',-4.03,39.63);
      INSERT INTO kenya_constituencies(id,code,county_id,name,slug,centroid_lat,centroid_lng) VALUES
      ('cs-fixture',900,'county-047','Starehe','starehe',-1.28,36.82),('cs-other',901,'county-001','Mvita','mvita',-4.03,39.63);
      INSERT INTO kenya_locations(id,county_id,constituency_id,name,slug,kind,latitude,longitude,source) VALUES
      ('loc-fixture','county-047','cs-fixture','CBD','cbd','TOWN',-1.28,36.82,'GEONAMES'),
      ('loc-merchant','county-047','cs-fixture','Seller custom area','custom','SHOPPING_CENTRE',-1.28,36.82,'MERCHANT'),
      ('loc-other','county-001','cs-other','Mvita','mvita','TOWN',-4.03,39.63,'GEONAMES');
      INSERT INTO comparison_products(id,title,slug,status,created_at,updated_at) VALUES ('located','Located shop product','located-model','PUBLISHED',1,1);`);
    const input={sellerName:"Physical shop",price:2000,offerType:"PHYSICAL",countyId:"county-047",constituencyId:"cs-fixture",locationId:"loc-fixture",locationName:"Untrusted text",address:"Shop 7",contactEmail:"private@example.test"};
    expect((await req(publicPath+"/located/submissions",{...input,locationId:"loc-other"})).status).toBe(400);
    expect((await req(publicPath+"/located/submissions",{...input,constituencyId:"cs-other"})).status).toBe(400);
    expect((await req(publicPath+"/located/submissions",input)).status).toBe(201);
    const pending=sqlite.prepare("SELECT offer_data FROM comparison_submissions").get() as {offer_data:string};
    expect(JSON.parse(pending.offer_data)).toMatchObject({countyId:"county-047",locationId:"loc-fixture",locationName:"CBD"});
    expect(sqlite.prepare("SELECT count(*) count FROM comparison_offers").get()).toEqual({count:0});
    // Published records (review/approval verified in comparison-approval.test.ts).
    const offer=sqlite.prepare("INSERT INTO comparison_offers(id,product_id,seller_name,price,offer_type,coverage,county_id,county_name,location_id,location_name,created_at,updated_at) VALUES (?,'located',?,2000,'PHYSICAL','LOCAL','county-047','Nairobi',?,?,1,1)");
    offer.run("mapped","Mapped shop","loc-fixture","old label");offer.run("custom","Custom area","loc-merchant","custom");offer.run("mismatch","Mismatched area","loc-other","unverified");
    const response=await req(publicPath+"/slug/located-model");expect(response.status).toBe(200);
    const data=(await response.json() as any).data;
    expect(data.offers.find((o:any)=>o.id==="mapped")).toMatchObject({locationId:"loc-fixture",locationName:"CBD",constituencyId:"cs-fixture",areaLatitude:-1.28,areaLongitude:36.82});
    expect(data.offers.find((o:any)=>o.id==="custom")).toMatchObject({locationId:"loc-merchant",areaLatitude:null,areaLongitude:null});
    expect(data.offers.find((o:any)=>o.id==="mismatch")).toMatchObject({locationId:null,constituencyId:null,areaLatitude:null,areaLongitude:null});
    expect(JSON.stringify(data)).not.toContain("private@example.test");
  });
});

describe("comparison Smart Ripple API",()=>{
 it("uses the original Kenol centre graph for exact, direct, second-hop, regional and national comparison offers",async()=>{
  const {sqlite,req}=await setup();
  const origin=searchStaticTowns({countyId:"county-021",q:"Kenol",limit:5}).find(t=>t.name.toLowerCase()==="kenol")!;
  const links=findStaticNeighborsForLocation(origin.id,24);
  const near=links[0],second=links.slice(8).find(n=>n.distanceKm<=35)!;
  expect(links.map(n=>n.id)).not.toContain(origin.id);
  expect(new Set(links.map(n=>n.id)).size).toBe(links.length);
  const regional=searchStaticTowns({q:"Nyeri",limit:15}).find(t=>t.name.toLowerCase()==="nyeri")!;
  const national=searchStaticTowns({q:"Mombasa",limit:15}).find(t=>t.name.toLowerCase()==="mombasa")!;
  expect(origin&&near&&second&&regional&&national).toBeTruthy();
  const locations=[origin,near,second,regional,national];
  let countyCode=500,constCode=800;
  for(const loc of locations){
   sqlite.prepare("INSERT OR IGNORE INTO kenya_counties(id,code,name,slug,centroid_lat,centroid_lng) VALUES (?,?,?,?,?,?)").run(loc.countyId,countyCode++,loc.countyName,loc.countyId,loc.latitude,loc.longitude);
   sqlite.prepare("INSERT OR IGNORE INTO kenya_constituencies(id,code,county_id,name,slug,centroid_lat,centroid_lng) VALUES (?,?,?,?,?,?,?)").run(loc.constituencyId,constCode++,loc.countyId,loc.constituencyName,loc.constituencyId,loc.latitude,loc.longitude);
   sqlite.prepare("INSERT OR IGNORE INTO kenya_locations(id,county_id,constituency_id,name,slug,kind,latitude,longitude,source) VALUES (?,?,?,?,?,?,?,?, 'GEONAMES')").run(loc.id,loc.countyId,loc.constituencyId,loc.name,"ripple-test-"+loc.id,loc.kind,loc.latitude,loc.longitude);
  }
  sqlite.prepare("INSERT INTO kenya_locations(id,county_id,constituency_id,name,slug,kind,latitude,longitude,source) VALUES (?,?,?,?,?,?,?,?, 'MERCHANT')").run("loc-unverified",origin.countyId,origin.constituencyId,"Unknown seller centre","loc-unverified","TOWN",origin.latitude,origin.longitude);
  sqlite.exec("INSERT INTO comparison_products(id,title,slug,status,created_at,updated_at) VALUES ('ripple-product','Ripple model','ripple-model','PUBLISHED',1,1)");
  const insert=sqlite.prepare("INSERT INTO comparison_offers(id,product_id,seller_name,price,offer_type,coverage,county_id,county_name,location_id,location_name,created_at,updated_at) VALUES (?,'ripple-product',?,2000,'PHYSICAL','LOCAL',?,?,?,?,1,1)");
  for(const loc of locations)insert.run("offer-"+loc.id,loc.name,loc.countyId,loc.countyName,loc.id,loc.name);
  insert.run("unknown","Unknown centre",origin.countyId,origin.countyName,"loc-unverified","Unknown centre");
  const response=await req(publicPath+"/ripple?locationId="+encodeURIComponent(origin.id));expect(response.status).toBe(200);
  const payload=(await response.json() as any).data, byId=new Map(payload.locations.map((x:any)=>[x.id,x]));
  expect(payload.origin).toMatchObject({id:origin.id,name:origin.name,mapped:true});
  expect(payload.directLinks).toHaveLength(8);expect(payload.coverage.locations).toBeGreaterThan(23000);
  expect(byId.get(origin.id)).toMatchObject({ring:0,distanceKm:0});
  expect(byId.get(near.id)).toMatchObject({ring:1,distanceKm:expect.any(Number),distanceKind:"linked_centre"});
  expect(byId.get(second.id)).toMatchObject({ring:2,distanceKm:expect.any(Number),distanceKind:"linked_centre"});
  expect(byId.get(regional.id)).toMatchObject({ring:3,distanceKind:"straight_line"});
  expect(byId.get(national.id)).toMatchObject({ring:4,distanceKind:"straight_line"});
  expect(byId.get("loc-unverified")).toMatchObject({ring:6,distanceKm:null});
  expect((await req(publicPath+"/ripple?locationId=not-a-centre")).status).toBe(404);
 });
});

it("refreshes only the selected comparison and its offers behind admin auth", async () => {
  const { sqlite, req } = await setup();
  const insert = sqlite.prepare("INSERT INTO comparison_products (id,title,status,created_at,updated_at) VALUES (?,?,?,1,1)");
  const offer = sqlite.prepare("INSERT INTO comparison_offers (id,product_id,seller_name,price,offer_type,created_at,updated_at) VALUES (?, ?, 'Test Seller', 100, 'ONLINE', 1, 1)");
  for (let i = 0; i < 1245; i++) {
    insert.run("target-" + i, "Fixture model " + i, i === 3 ? "DRAFT" : "PUBLISHED");
    offer.run("offer-" + i, "target-" + i);
  }
  const path = "/api/platform/admin/comparisons";
  expect((await req(path + "?productId=target-3")).status).toBe(401);
  const selected = await req(path + "?productId=target-3", undefined, {admin:true});
  expect(selected.status).toBe(200);
  const body = await selected.json() as any;
  expect(body.data).toHaveLength(1);
  expect(body.data[0]).toMatchObject({id:"target-3",status:"DRAFT",offers:[{id:"offer-3",productId:"target-3"}]});
  const absent = await req(path + "?productId=none", undefined, {admin:true});
  expect(await absent.json()).toEqual({success:true,data:[]});
  expect((await req(path + "?productId=", undefined, {admin:true})).status).toBe(400);
  const full = await req(path, undefined, {admin:true});
  expect((await full.json() as any).data).toHaveLength(1245);
});
