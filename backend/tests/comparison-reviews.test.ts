import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { Hono } from "hono";
import { sign } from "hono/jwt";
import { afterEach, describe, expect, it } from "vitest";
import { comparisonsRouter } from "../src/modules/platform/comparisons.routes";
import { platformAdminRouter } from "../src/modules/platform/admin.routes";
import { globalErrorHandler } from "../src/security/error-handler";
import type { AppEnv } from "../src/types/context";

const publicPath = "/api/platform/comparisons";
const adminPath = "/api/platform/admin/comparison-reviews";
const origin = "https://store254.co.ke";
const secret = "fixture-only-comparison-product-admin-signing-key";
const fixture = { name:"Customer A", email:"review@example.test", rating:4, body:"Good picture quality on this TV." };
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
  const env = { DB: { prepare, batch } as unknown as D1Database, PLATFORM_ADMIN_JWT_SECRET: secret, JWT_SECRET: secret };
  const app = new Hono<AppEnv>();
  app.onError(globalErrorHandler);
  app.route(publicPath, comparisonsRouter);
  app.route("/api/platform/admin", platformAdminRouter);
  const token = await sign({ role: "SUPER_ADMIN", iss: "store254-platform", aud: "store254-platform-admin",
    sub: "test-admin", exp: Math.floor(Date.now() / 1000) + 60 }, secret, "HS256");
  function req(path: string, body?: unknown, options: { admin?: boolean; ip?: string; method?: string; origin?: string } = {}) {
    const headers = new Headers({ Origin: options.origin ?? origin, "CF-Connecting-IP": options.ip ?? "fixture-" + (++fixtureIp) });
    if (options.admin) headers.set("Cookie", "__Host-store254_admin_session=" + token);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return app.request(origin + path, { method: options.method ?? (body === undefined ? "GET" : "POST"), headers,
      ...(body === undefined ? {} : {body: JSON.stringify(body)}) }, env);
  }
  return { sqlite, req, getMaxBinds: () => maxBinds };
}


describe("Product reviews",()=>{
  it("persists moderation and exposes only approved genuine ratings",async()=>{
    const {sqlite,req}=await setup();
    sqlite.exec("INSERT INTO comparison_products(id,title,status,created_at,updated_at) VALUES ('tv','TV','PUBLISHED',1,1),('private','Draft','DRAFT',1,1)");
    const path=publicPath+"/reviews/tv";
    const empty= {success:true,data:{count:0,average:null,reviews:[],hasMore:false}};
    expect(await (await req(path)).json()).toEqual(empty);
    expect((await req(publicPath+"/reviews/private")).status).toBe(404);
    expect((await req(publicPath+"/reviews/absent",{...fixture,email:"absent@example.test"})).status).toBe(404);
    expect((await req(path,{...fixture,rating:6,email:"invalid-rating@example.test"})).status).toBe(400);
    expect((await req(path,{...fixture,verified:true,email:"invalid-field@example.test"})).status).toBe(400);
    expect((await req(path,fixture,{origin:"https://evil.test"})).status).toBe(403);
    expect((await req(path,fixture)).status).toBe(201);
    expect((await req(path,{...fixture,email:" REVIEW@example.test ",rating:1})).status).toBe(200);
    expect(await (await req(path)).json()).toEqual(empty);
    expect((await req(adminPath)).status).toBe(401);
    const admin={admin:true};
    const row=(await (await req(adminPath,undefined,admin)).json() as any).data.reviews[0];
    expect(row).toMatchObject({name:fixture.name,rating:4,status:"PENDING"});
    expect(JSON.stringify(row)).not.toMatch(/reviewer_key|review@example.test/);
    expect((await req(adminPath+"/"+row.id+"/review",{decision:"APPROVE"})).status).toBe(401);
    expect((await req(adminPath+"/"+row.id+"/review",{decision:"APPROVE"},admin)).status).toBe(200);
    const approved=await (await req(path)).json() as any;
    expect(approved).toMatchObject({success:true,data:{count:1,average:4,reviews:[{name:fixture.name,rating:4,body:fixture.body}]}});
    expect(JSON.stringify(approved)).not.toMatch(/reviewer_key|review@example.test/);
    expect((await req(adminPath+"/"+row.id+"/review",{decision:"APPROVE"},admin)).status).toBe(409);
    expect((await req(adminPath+"/"+row.id+"/review",{decision:"REJECT"},admin)).status).toBe(200);
    expect(await (await req(path)).json()).toEqual(empty);
    expect((await req(adminPath+"/"+row.id+"/review",{decision:"APPROVE"},admin)).status).toBe(409);
  });
  it("bounds reads and rate limits requests",async()=>{
    const {sqlite,req}=await setup();
    sqlite.exec("INSERT INTO comparison_products(id,title,status,created_at,updated_at) VALUES ('tv','TV','PUBLISHED',1,1)");
    const path=publicPath+"/reviews/tv";
    for(let i=0;i<6;i++) expect((await req(path,{...fixture,email:"spam"+i+"@example.test"},{ip:"same-review-test"})).status).toBe(i===5?429:201);
    const insert=sqlite.prepare("INSERT INTO comparison_reviews(id,product_id,reviewer_key,display_name,rating,body,status,created_at) VALUES (?, 'tv', ?, 'Customer', ?, 'Fixture review', 'APPROVED', ?)");
    for(let i=0;i<21;i++) insert.run("r"+i,"key"+i,i===20?5:4,i);
    const first=await (await req(path+"?page=1")).json() as any;
    expect(first.data.count).toBe(21); expect(first.data.reviews).toHaveLength(20); expect(first.data.hasMore).toBe(true);
    const second=await (await req(path+"?page=2")).json() as any;
    expect(second.data.reviews).toHaveLength(1); expect(second.data.hasMore).toBe(false);
    expect((await req(path+"?page=99999")).status).toBe(400);
  });
});
