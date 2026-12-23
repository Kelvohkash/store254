import { beforeEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { eq } from "drizzle-orm";
import app from "../src/index";
import { legacyPlatformHandlerFixture } from "./legacy-route-fixtures";
import { createDb } from "../src/db";
import { tenants } from "../src/db/schema/tenants";
import { users } from "../src/db/schema/users";
import { categories } from "../src/db/schema/categories";
import { attributeDefinitions } from "../src/db/schema/attributes";
import { createAccessToken, createCustomerSsoToken } from "../src/security/jwt";
import { CUSTOMER_SESSION_COOKIE } from "../src/security/session-cookie";
import { getStaticLocationById } from "../src/modules/platform/kenya-static-data";
import { sanitizePublicItemMetadata } from "../src/modules/catalog/items.routes";

function normalizeSqlParam(v: unknown): string | number | Uint8Array | null {
  if (v === undefined || v === null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof Date) return Math.floor(v.getTime() / 1000);
  if (typeof v === "number" || typeof v === "string" || v instanceof Uint8Array) return v;
  return JSON.stringify(v);
}

function createSqliteD1Shim(sqlite: DatabaseSync): D1Database {
  const makePrepared = (query: string, boundParams: unknown[] = []) => {
    const stmt = sqlite.prepare(query);
    const params = boundParams.map(normalizeSqlParam);

    return {
      bind(...nextParams: unknown[]) {
        return makePrepared(query, nextParams);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const row = stmt.get(...(params as any[])) as Record<string, unknown> | undefined;
        if (!row) return null;
        if (colName) return (row[colName] as T) ?? null;
        return row as T;
      },
      async all<T = Record<string, unknown>>() {
        const results = stmt.all(...(params as any[])) as T[];
        return { success: true, results, meta: {} };
      },
      async run() {
        const info = stmt.run(...(params as any[]));
        return {
          success: true,
          results: [],
          meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
        };
      },
      async raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[]> {
        stmt.setReturnArrays(true);
        const values = stmt.all(...(params as any[])) as unknown as T[];
        stmt.setReturnArrays(false);
        if (options?.columnNames) {
          const cols = stmt.columns().map((c) => c.name);
          return cols.length ? ([cols as unknown as T, ...values]) : [];
        }
        return values;
      },
    };
  };

  return {
    prepare(query: string) {
      return makePrepared(query);
    },
    async dump() {
      return new ArrayBuffer(0);
    },
    async batch(statements: any[]) {
      const results = [];
      for (const s of statements) {
        results.push(await s.all());
      }
      return results;
    },
    async exec(query: string) {
      sqlite.exec(query);
      return { count: 0, duration: 0 };
    },
  } as unknown as D1Database;
}

function initTestSchema(sqlite: DatabaseSync) {
  sqlite.exec(`
    CREATE TABLE tenants (
      id text PRIMARY KEY NOT NULL,
      name text NOT NULL,
      subdomain text NOT NULL UNIQUE,
      custom_domain text UNIQUE,
      business_type text NOT NULL DEFAULT 'RETAIL',
      currency text NOT NULL DEFAULT 'KES',
      status text NOT NULL DEFAULT 'PENDING',
      settings text DEFAULT '{}',
      subscription_amount integer,
      subscription_due_at integer,
      county_id text,
      constituency_id text,
      location_id text,
      location_label text,
      created_at integer NOT NULL DEFAULT (unixepoch()),
      updated_at integer NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE users (
      id text PRIMARY KEY NOT NULL,
      tenant_id text NOT NULL,
      email text NOT NULL,
      password_hash text NOT NULL,
      full_name text,
      avatar_url text,
      google_id text,
      phone text,
      role text NOT NULL DEFAULT 'CUSTOMER',
      status text NOT NULL DEFAULT 'ACTIVE',
      email_verified_at integer,
      token_version integer NOT NULL DEFAULT 0,
      last_login_at integer,
      created_at integer NOT NULL DEFAULT (unixepoch()),
      updated_at integer NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE categories (
      id text PRIMARY KEY NOT NULL,
      tenant_id text NOT NULL,
      parent_id text,
      name text NOT NULL,
      slug text NOT NULL,
      description text,
      icon text,
      display_order integer NOT NULL DEFAULT 0,
      is_active integer NOT NULL DEFAULT 1,
      created_at integer NOT NULL DEFAULT (unixepoch()),
      updated_at integer NOT NULL DEFAULT (unixepoch())
    );
    CREATE UNIQUE INDEX categories_tenant_slug_idx ON categories (tenant_id, slug);
    CREATE TABLE attribute_definitions (
      id text PRIMARY KEY NOT NULL,
      tenant_id text NOT NULL,
      category_id text,
      code text NOT NULL,
      name text NOT NULL,
      type text NOT NULL DEFAULT 'TEXT',
      options text DEFAULT '[]',
      unit text,
      is_filterable integer NOT NULL DEFAULT 1,
      is_required integer NOT NULL DEFAULT 0,
      display_order integer NOT NULL DEFAULT 0,
      created_at integer NOT NULL DEFAULT (unixepoch()),
      updated_at integer NOT NULL DEFAULT (unixepoch())
    );
    CREATE UNIQUE INDEX attr_def_tenant_category_code_idx ON attribute_definitions (tenant_id, category_id, code);
    CREATE TABLE items (
      id text PRIMARY KEY NOT NULL,
      tenant_id text NOT NULL,
      category_id text,
      title text NOT NULL,
      slug text NOT NULL,
      description text,
      item_type text NOT NULL DEFAULT 'PHYSICAL',
      base_price integer NOT NULL,
      compare_at_price integer,
      cost_price integer,
      sku text,
      barcode text,
      track_inventory integer NOT NULL DEFAULT 1,
      stock_quantity integer NOT NULL DEFAULT 0,
      status text NOT NULL DEFAULT 'PUBLISHED',
      images text DEFAULT '[]',
      attributes text DEFAULT '{}',
      metadata text DEFAULT '{}',
      created_at integer NOT NULL DEFAULT (unixepoch()),
      updated_at integer NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE kenya_counties (
      id text PRIMARY KEY NOT NULL,
      name text NOT NULL,
      code text,
      centroid_lat real,
      centroid_lng real
    );
    CREATE TABLE kenya_constituencies (
      id text PRIMARY KEY NOT NULL,
      county_id text NOT NULL,
      name text NOT NULL,
      centroid_lat real,
      centroid_lng real
    );
    CREATE TABLE kenya_locations (
      id text PRIMARY KEY NOT NULL,
      county_id text NOT NULL,
      constituency_id text NOT NULL,
      name text NOT NULL,
      kind text NOT NULL DEFAULT 'TOWN',
      latitude real,
      longitude real,
      is_custom integer NOT NULL DEFAULT 0,
      created_at integer NOT NULL DEFAULT (unixepoch())
    );
  `);
}

describe("Real Estate Business Template & Backend Tuner", () => {
  let sqlite: DatabaseSync;
  let d1: D1Database;
  let env: any;

  beforeEach(() => {
    sqlite = new DatabaseSync(":memory:");
    initTestSchema(sqlite);
    d1 = createSqliteD1Shim(sqlite);
    env = {
      DB: d1,
      JWT_SECRET: "test-jwt-secret-key-at-least-32-chars",
      PRIMARY_DOMAIN: "store254.co.ke",
      ENVIRONMENT: "development",
    };
  });

  it("tunes backend categories & filterable attributes based on pre-start onboarding selections", async () => {
    const kilimani = getStaticLocationById("loc-gn-8477699")!;
    expect(kilimani).toBeDefined();

    const ssoToken = await createCustomerSsoToken(
      {
        sub: "google-re-owner-1",
        email: "realtor@example.com",
        name: "Grace Wambui",
        emailVerified: true,
      },
      env.JWT_SECRET,
      3600
    );

    const regRes = await legacyPlatformHandlerFixture.request(
      "https://store254.co.ke/api/platform/register-store",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://store254.co.ke",
          Cookie: `${CUSTOMER_SESSION_COOKIE}=${ssoToken}`,
        },
        body: JSON.stringify({
          storeName: "Savannah Plots & Apartments",
          subdomain: "savannahplots",
          businessType: "REAL_ESTATE",
          primaryColor: "#16805a",
          templateId: "real-estate",
          templateConfig: {
            propertyTypes: ["apartments", "land"],
            transactionTypes: ["sale", "installment"],
            trustSignals: {
              readyTitleDeeds: true,
              freeSiteVisits: true,
              flexibleInstallments: true,
            },
          },
          ownerFullName: "Grace Wambui",
          ownerPhone: "0712345678",
          ownerPassword: "StrongPassword123!",
          countyId: kilimani.countyId,
          locationId: kilimani.id,
          acceptedTerms: true,
        }),
      },
      env
    );

    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as any;
    expect(regJson.success).toBe(true);
    expect(regJson.data.store.templateId).toBe("real-estate");
    expect(regJson.data.store.templateConfig.propertyTypes).toEqual(["apartments", "land"]);
    expect(regJson.data.store.templateTuning.categoriesProvisioned).toBeGreaterThan(0);

    const tenantId = regJson.data.store.id as string;
    const db = createDb(d1);

    const [savedTenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    expect((savedTenant.settings as any)?.primaryColor).toBe("#16805a");
    expect((savedTenant.settings as any)?.templateId).toBe("real-estate");

    const cats = await db.select().from(categories).where(eq(categories.tenantId, tenantId));
    const catSlugs = cats.map((c) => c.slug);
    expect(catSlugs).toContain("apartments-for-sale");
    expect(catSlugs).toContain("land-plots");
    expect(catSlugs).toContain("50x100-plots");
    // Should NOT create houses or commercial since user did not select them
    expect(catSlugs).not.toContain("houses-villas");
    expect(catSlugs).not.toContain("commercial-spaces");

    const attrs = await db
      .select()
      .from(attributeDefinitions)
      .where(eq(attributeDefinitions.tenantId, tenantId));
    const attrCodes = attrs.map((a) => a.code);
    expect(attrCodes).toContain("bedrooms");
    expect(attrCodes).toContain("plot_size");
    expect(attrCodes).toContain("title_type");
    expect(attrCodes).toContain("payment_plan");
    expect(attrCodes).not.toContain("commercial_type");

    const txAttr = attrs.find((a) => a.code === "transaction_type");
    expect(txAttr?.options).toEqual(["Cash Sale", "Installment Plan"]);
  });

  it("supports re-tuning backend in Admin and submitting/managing Site Visit & Lead inquiries", async () => {
    const tenantId = "tenant-re-001";
    const ownerId = "owner-re-001";
    const db = createDb(d1);

    await db.insert(tenants).values({
      id: tenantId,
      name: "Kitengela Prime Realty",
      subdomain: "kitengelaprime",
      businessType: "REAL_ESTATE",
      status: "ACTIVE",
      settings: { primaryColor: "#0d9488", templateId: "real-estate" },
    });

    await db.insert(users).values({
      id: ownerId,
      tenantId,
      email: "owner@kitengelaprime.co.ke",
      passwordHash: "hashed",
      fullName: "Kitengela Owner",
      role: "OWNER",
      status: "ACTIVE",
      tokenVersion: 0,
    });

    const ownerToken = await createAccessToken(
      {
        id: ownerId,
        tenantId,
        email: "owner@kitengelaprime.co.ke",
        role: "OWNER",
        tokenVersion: 0,
      },
      env.JWT_SECRET
    );

    // 1. Admin re-tunes to add Commercial + Houses
    const tuneRes = await app.fetch(
      new Request("https://kitengelaprime.store254.co.ke/api/store/settings/real-estate-tune", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ownerToken}`,
          "X-Tenant-Slug": "kitengelaprime",
        },
        body: JSON.stringify({
          propertyTypes: ["houses", "commercial"],
          transactionTypes: ["sale"],
          agencyStats: { yearsExperience: 10, propertiesSold: 250, happyClients: 500 },
        }),
      }),
      env
    );
    expect(tuneRes.status).toBe(200);
    const tuneJson = (await tuneRes.json()) as any;
    expect(tuneJson.data.categoriesProvisioned).toBeGreaterThan(0);

    const attrsAfter = await db
      .select()
      .from(attributeDefinitions)
      .where(eq(attributeDefinitions.tenantId, tenantId));
    expect(attrsAfter.map((a) => a.code)).toContain("commercial_type");

    // 2. Public storefront submits a Site Visit booking
    const visitRes = await app.fetch(
      new Request("https://kitengelaprime.store254.co.ke/api/store/inquiries", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Tenant-Slug": "kitengelaprime",
        },
        body: JSON.stringify({
          inquiryType: "SITE_VISIT",
          itemTitle: "Kitengela 50x100 Plot",
          customerName: "Samuel Mwangi",
          customerPhone: "0722334455",
          preferredDate: "2026-12-12",
          preferredTime: "09:30 AM",
          guestsCount: 2,
          pickupPoint: "Kencom CBD",
        }),
      }),
      env
    );
    expect(visitRes.status).toBe(201);
    const visitJson = (await visitRes.json()) as any;
    const inquiryId = visitJson.data.id as string;

    // 3. Merchant views & updates inquiry status
    const listRes = await app.fetch(
      new Request("https://kitengelaprime.store254.co.ke/api/store/inquiries", {
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          "X-Tenant-Slug": "kitengelaprime",
        },
      }),
      env
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as any;
    expect(listJson.data).toHaveLength(1);
    expect(listJson.data[0].customerName).toBe("Samuel Mwangi");

    const patchRes = await app.fetch(
      new Request(`https://kitengelaprime.store254.co.ke/api/store/inquiries/${inquiryId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ownerToken}`,
          "X-Tenant-Slug": "kitengelaprime",
        },
        body: JSON.stringify({ status: "SCHEDULED" }),
      }),
      env
    );
    expect(patchRes.status).toBe(200);
    const patchJson = (await patchRes.json()) as any;
    expect(patchJson.data.status).toBe("SCHEDULED");
  });

  it("sanitizes public realEstate item metadata safely", () => {
    const out = sanitizePublicItemMetadata({
      sellerEmail: "secret@internal.test",
      realEstate: {
        transactionType: "sale",
        category: "land",
        status: "featured",
        installmentPlan: { depositPercent: 30, months: 12 },
        videoUrl: "https://youtube.com/watch?v=123",
        landmarkDistance: "800m off Namanga Rd",
      },
    });
    expect(out.sellerEmail).toBeUndefined();
    expect((out.realEstate as any)?.transactionType).toBe("sale");
    expect((out.realEstate as any)?.installmentPlan?.months).toBe(12);
    expect((out.realEstate as any)?.landmarkDistance).toBe("800m off Namanga Rd");
  });

  it("sanitizes public rental item metadata with Kenyan rental terms safely", () => {
    const out = sanitizePublicItemMetadata({
      internalOwnerNote: "strip me",
      rental: {
        primaryType: "residential",
        unitType: "bedsitter",
        pricingMode: "monthly-ksh",
        monthlyRentKsh: 11500,
        depositStructure: "water-electricity-deposit",
        depositAmountKsh: 11500,
        utilityDepositKsh: 2500,
        serviceChargeKsh: 1000,
        availabilityStatus: "units-remaining",
        unitsRemaining: 3,
        utilities: ["Prepaid Electricity Tokens", "Borehole Water", "Wi-Fi / Fibre Ready"],
        parkingSlots: 1,
      },
    });
    expect(out.internalOwnerNote).toBeUndefined();
    const rental = out.rental as any;
    expect(rental?.primaryType).toBe("residential");
    expect(rental?.unitType).toBe("bedsitter");
    expect(rental?.monthlyRentKsh).toBe(11500);
    expect(rental?.utilityDepositKsh).toBe(2500);
    expect(rental?.unitsRemaining).toBe(3);
    expect(rental?.utilities).toContain("Prepaid Electricity Tokens");
  });

  it("tunes Rentals backend via /api/store/settings/rentals-tune and auto-categorizes rentals, sales, and land on POST /api/items", async () => {
    const tenantId = "tenant-royal-001";
    const ownerId = "owner-royal-001";
    const db = createDb(d1);

    await db.insert(tenants).values({
      id: tenantId,
      name: "Royal Properties",
      subdomain: "royal",
      businessType: "REAL_ESTATE",
      status: "ACTIVE",
      settings: { primaryColor: "#0d9488", templateId: "real-estate" },
    });

    await db.insert(users).values({
      id: ownerId,
      tenantId,
      email: "owner@royalproperties.test",
      passwordHash: "hashed",
      fullName: "Royal Owner",
      role: "OWNER",
      status: "ACTIVE",
      tokenVersion: 0,
    });

    const ownerToken = await createAccessToken(
      {
        id: ownerId,
        tenantId,
        role: "OWNER",
        email: "owner@royalproperties.test",
        tokenVersion: 0,
      },
      env.JWT_SECRET
    );

    // 1. Tune rentals backend
    const tuneRes = await app.fetch(
      new Request("https://royal.store254.co.ke/api/store/settings/rentals-tune", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ownerToken}`,
          "X-Tenant-Slug": "royal",
        },
        body: JSON.stringify({
          primaryRentalTypes: ["residential", "commercial", "mixed-use"],
        }),
      }),
      env
    );
    expect(tuneRes.status).toBe(200);
    const tuneJson = (await tuneRes.json()) as any;
    expect(tuneJson.data.categoriesProvisioned).toBeGreaterThan(0);

    // 2. Auto-categorize Residential Rental without categoryId
    const resRentResp = await app.fetch(
      new Request("https://royal.store254.co.ke/api/items", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ownerToken}`,
          "X-Tenant-Slug": "royal",
        },
        body: JSON.stringify({
          title: "Ruaka Clean Bedsitter Near Quickmart",
          basePrice: 12000,
          itemType: "PHYSICAL",
          status: "PUBLISHED",
          categoryId: null,
          attributes: { location: "Ruaka, Kiambu" },
          metadata: {
            rental: {
              primaryType: "residential",
              unitType: "bedsitter",
              pricingMode: "monthly-ksh",
              monthlyRentKsh: 12000,
              depositStructure: "1-month",
              availabilityStatus: "vacant-now",
              utilities: ["Prepaid Electricity Tokens", "Piped Council Water"],
            },
          },
        }),
      }),
      env
    );
    expect(resRentResp.status).toBe(201);
    const resRentJson = (await resRentResp.json()) as any;
    expect(resRentJson.data.categoryId).toBeTruthy();

    // 3. Auto-categorize Commercial Godown Rental without categoryId
    const commRentResp = await app.fetch(
      new Request("https://royal.store254.co.ke/api/items", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ownerToken}`,
          "X-Tenant-Slug": "royal",
        },
        body: JSON.stringify({
          title: "Industrial Area Modern Godown 3500 SqFt",
          basePrice: 140000,
          itemType: "PHYSICAL",
          status: "PUBLISHED",
          attributes: { location: "Industrial Area, Nairobi" },
          metadata: {
            rental: {
              primaryType: "commercial",
              unitType: "warehouse-godown",
              pricingMode: "per-sqft-ksh",
              ratePerSqFtKsh: 40,
              floorAreaSqFt: 3500,
              monthlyRentKsh: 140000,
              depositStructure: "2-months",
              availabilityStatus: "next-month",
              availableFrom: "Next Month",
            },
          },
        }),
      }),
      env
    );
    expect(commRentResp.status).toBe(201);
    const commRentJson = (await commRentResp.json()) as any;
    expect(commRentJson.data.categoryId).toBeTruthy();
    expect(commRentJson.data.categoryId).not.toBe(resRentJson.data.categoryId);

    // 4. Auto-categorize Land Plot separately from Rentals
    const landResp = await app.fetch(
      new Request("https://royal.store254.co.ke/api/items", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ownerToken}`,
          "X-Tenant-Slug": "royal",
        },
        body: JSON.stringify({
          title: "Kenol 50x100 Plot Ready Title Deed",
          basePrice: 950000,
          itemType: "PHYSICAL",
          status: "PUBLISHED",
          attributes: { location: "Kenol, Murang'a", plot_size: "50x100 ft", title_type: "Freehold" },
          metadata: {
            realEstate: {
              transactionType: "sale",
              category: "land",
              status: "available",
            },
          },
        }),
      }),
      env
    );
    expect(landResp.status).toBe(201);
    const landJson = (await landResp.json()) as any;
    expect(landJson.data.categoryId).toBeTruthy();
    expect(landJson.data.categoryId).not.toBe(resRentJson.data.categoryId);
  });
});
