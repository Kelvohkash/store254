import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { eq, and, desc, inArray, ne, asc, like } from "drizzle-orm";
import type { AppEnv } from "../../types/context";
import { createDb } from "../../db";
import { tenants } from "../../db/schema/tenants";
import { users } from "../../db/schema/users";
import { items } from "../../db/schema/items";
import { orders } from "../../db/schema/orders";
import { tenantPaymentConfigs } from "../../db/schema/payment-configs";
import { AppError } from "../../security/error-handler";
import { generateUUID, hashOtp, timingSafeEqual } from "../../security/crypto";
import { sanitizeSubdomain } from "../../security/sanitize";
import { EmailService } from "../../services/email.service";
import { sign, verify } from "hono/jwt";
import { rateLimiter } from "../../security/rate-limiter";
import { requireSecret } from "../../security/secrets";
import { encryptPaymentConfig } from "../../security/payment-credentials";
import { detectImageMimeFromBytes } from "../../lib/media-validation";
import { comparisonOriginalName, comparisonUploadName } from "../../lib/comparison-media-name";
import { platformBillingSettings } from "../../db/schema/platform-billing";
import { copyrightReports } from "../../db/schema/copyright-reports";
import { comparisonCategories, comparisonOffers, comparisonProducts, comparisonSubmissions } from "../../db/schema/price-comparisons";
import { handleComparisonMcp } from "./comparison-mcp";
import { comparisonOfferSchema } from "./comparison-offer.schema";
import { approveComparisonOffer } from "./comparison-approval";
import { comparisonIdentityShape, comparisonIdentityValues, findComparisonDuplicate,
  hasComparisonIdentityInput, normalizedComparisonTitle, validateComparisonIdentity } from "./comparison-identity";
import { adminComparisonReviewsRouter } from "./comparison-reviews.routes";
import { adminComparisonProductRequestsRouter } from "./comparison-product-requests.routes";
import { activeImageSources, storedImageUrls } from "./comparison-agent-media";
import { icecatImagePattern, readIcecatPreview, readIcecatPreviewImage } from "./comparison-icecat-preview";
import { kenyaCounties, kenyaConstituencies, kenyaLocations } from "../../db/schema/kenya-locations";
import { linkNeighborsForNewLocation } from "./locations.service";
import {
  executeImageTakedown,
  extractMediaReference,
  matchesReportedImage,
} from "../../services/copyright-takedown.service";

export const platformAdminRouter = new Hono<AppEnv>();

const adminLoginSchema = z.object({
  username: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(256),
});

const platformBillingSettingsSchema = z.object({
  amount: z.number().int().min(0).max(10_000_000).default(0),
  shortcodeType: z.enum(["PAYBILL", "BUY_GOODS"]),
});
const storeBillingPriceSchema = z.object({
  amount: z.number().int().min(1).max(10_000_000).nullable(),
});
const amendSubdomainSchema = z.object({
  subdomain: z.string().trim().min(2).max(32),
});


const comparisonFilterSchema = z.object({
  key: z.string().trim().min(1).max(40).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
  label: z.string().trim().min(1).max(80),
  type: z.enum(["text", "number", "select", "boolean"]),
  options: z.array(z.string().trim().min(1).max(80)).max(40).optional().default([]),
});
const comparisonCategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  filters: z.array(comparisonFilterSchema).max(12).default([]),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});
const platformLocationSchema = z.object({
  name: z.string().trim().min(2).max(100),
  countyId: z.string().trim().min(1).max(64),
  constituencyId: z.string().trim().min(1).max(64),
  kind: z.enum(["TOWN", "ESTATE", "SHOPPING_CENTRE", "TRADING_CENTRE"]),
  latitude: z.number().min(-5).max(6).optional(),
  longitude: z.number().min(33).max(42).optional(),
});

const comparisonProductSchema = z.object({
  title: z.string().trim().min(2).max(160),
  ...comparisonIdentityShape,
  description: z.string().trim().max(3000).default(""),
  categoryId: z.string().trim().max(64).nullable().optional(),
  attributes: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  imageUrl: z.string().trim().max(2048).optional().nullable(),
  imageUrls: z.array(z.string().trim().min(1).max(2048)).max(5).default([]),
  marketPrice: z.number().int().min(1).max(100_000_000).optional().nullable(),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).default("DRAFT"),
  isFeatured: z.boolean().default(false),
  offers: z.array(comparisonOfferSchema).max(30).default([]),
}).superRefine((product, ctx) => {
  validateComparisonIdentity(product, ctx);
  const offers = Array.isArray(product.offers) ? product.offers : [];
  if (product.status === "PUBLISHED" && offers.length === 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["offers"], message: "Add at least one shop offer before publishing." });
  }
  const submittedImages = Array.isArray(product.imageUrls) ? product.imageUrls : [];
  const imageUrls = submittedImages.length ? submittedImages : (product.imageUrl ? [product.imageUrl] : []);
  for (const imageUrl of imageUrls) {
    const uploadedComparisonImage = comparisonMediaKey(imageUrl);
    try {
      if (!uploadedComparisonImage && !icecatImagePattern.test(imageUrl)) {
        const url = new URL(imageUrl);
        if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("unsafe protocol");
      }
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["imageUrls"], message: "Enter valid http or https image URLs." });
    }
  }
});

function cleanContactString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractPhoneFromWhatsapp(whatsapp: string | null): string | null {
  if (!whatsapp) return null;
  const trimmed = whatsapp.trim();
  if (!trimmed) return null;
  if (!/^[a-z][a-z\d+.-]*:/i.test(trimmed)) {
    return trimmed.replace(/\D/g, "").length >= 6 ? trimmed : null;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    if (host === "wa.me") {
      const digits = url.pathname.replace(/\D/g, "");
      return digits.length >= 6 ? `+${digits}` : null;
    }
    if (host === "api.whatsapp.com" || host === "whatsapp.com" || host === "www.whatsapp.com") {
      const digits = (url.searchParams.get("phone") || "").replace(/\D/g, "");
      return digits.length >= 6 ? `+${digits}` : null;
    }
  } catch {
    return null;
  }
  return null;
}

function extractStoreContact(rawSettings: unknown): {
  contactPhone: string | null;
  whatsapp: string | null;
  contactEmail: string | null;
} {
  let parsed: unknown = rawSettings;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      parsed = null;
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { contactPhone: null, whatsapp: null, contactEmail: null };
  }
  const obj = parsed as Record<string, unknown>;
  const rawSocials = obj.socialLinks;
  const socialLinks =
    rawSocials && typeof rawSocials === "object" && !Array.isArray(rawSocials)
      ? (rawSocials as Record<string, unknown>)
      : {};
  return {
    contactPhone: cleanContactString(obj.contactPhone) || cleanContactString(obj.phone),
    whatsapp: cleanContactString(socialLinks.whatsapp),
    contactEmail: cleanContactString(obj.contactEmail),
  };
}

function normalizePhoneDigitsForSearch(phone: string | null): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0") && digits.length === 10 && (digits[1] === "7" || digits[1] === "1")) {
    return `254${digits.slice(1)}`;
  }
  if ((digits.startsWith("7") || digits.startsWith("1")) && digits.length === 9) {
    return `254${digits}`;
  }
  return digits;
}

async function matchesSecret(provided: string, expected: string): Promise<boolean> {
  const [providedHash, expectedHash] = await Promise.all([hashOtp(provided), hashOtp(expected)]);
  return timingSafeEqual(providedHash, expectedHash);
}

function getCookie(c: Context<AppEnv>, name: string): string | null {
  const cookieHeader = c.req.header("cookie") || "";
  const match = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`));
  return match ? match.slice(name.length + 1) : null;
}

function setAdminSessionCookie(c: Context<AppEnv>, token: string): void {
  const maxAge = 24 * 60 * 60; // 24 hours
  c.header(
    "Set-Cookie",
    `__Host-store254_admin_session=${token}; Path=/; Max-Age=${maxAge}; SameSite=Strict; Secure; HttpOnly`
  );
}

function clearAdminSessionCookie(c: Context<AppEnv>): void {
  c.header(
    "Set-Cookie",
    `__Host-store254_admin_session=; Path=/; Max-Age=0; SameSite=Strict; Secure; HttpOnly`
  );
}

const ADMIN_JWT_ISSUER = "store254-platform";
const ADMIN_JWT_AUDIENCE = "store254-platform-admin";

async function verifySuperAdminJwt(token: string, jwtSecret: string) {
  const payload = await verify(token, jwtSecret, "HS256");
  const now = Math.floor(Date.now() / 1000);
  if (
    !payload ||
    payload.role !== "SUPER_ADMIN" ||
    payload.iss !== ADMIN_JWT_ISSUER ||
    payload.aud !== ADMIN_JWT_AUDIENCE ||
    typeof payload.exp !== "number" ||
    !Number.isFinite(payload.exp) ||
    payload.exp <= now
  ) {
    return null;
  }
  return payload;
}

export async function readPlatformAdminSession(request: Request, env: AppEnv["Bindings"]): Promise<{ id: string } | null> {
  const token = request.headers.get("Cookie")?.split(";").map(part => part.trim())
    .find(part => part.startsWith("__Host-store254_admin_session="))?.slice("__Host-store254_admin_session=".length);
  const secret = env.PLATFORM_ADMIN_JWT_SECRET;
  if (!token || !secret) return null;
  try {
    const payload = await verifySuperAdminJwt(token, secret);
    return payload?.sub === "super-admin" ? { id: payload.sub } : null;
  } catch {
    return null;
  }
}

function assertAdminOrigin(c: Context<AppEnv>): void {
  const origin = c.req.header("origin");
  if (!origin) {
    const secFetchSite = c.req.header("sec-fetch-site");
    if (secFetchSite === "same-origin") {
      return;
    }
    throw new AppError("A valid platform origin is required.", 403, "INVALID_ORIGIN");
  }

  try {
    const url = new URL(origin);
    const primaryDomain = (c.env?.PRIMARY_DOMAIN || "store254.co.ke").toLowerCase();
    const isDev = c.env?.ENVIRONMENT === "development";

    if (
      isDev &&
      (url.hostname === "localhost" ||
        url.hostname === "127.0.0.1" ||
        url.hostname.endsWith(".localhost"))
    ) {
      return;
    }

    // Admin sessions may be initiated only from apex/www platform UI domains.
    if (
      (url.protocol === "https:" || isDev) &&
      (url.hostname.toLowerCase() === primaryDomain || url.hostname.toLowerCase() === `www.${primaryDomain}`)
    ) {
      return;
    }

    // Check additional configured frontend origins (explicit non-empty matches only)
    const configured = (c.env?.FRONTEND_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if ((url.protocol === "https:" || isDev) && configured.includes(url.origin)) {
      return;
    }
  } catch {
    throw new AppError("A valid platform origin is required.", 403, "INVALID_ORIGIN");
  }

  throw new AppError("A valid platform origin is required.", 403, "INVALID_ORIGIN");
}

// 0. Super Admin Status & Identity Endpoint (Publicly callable to inspect session)
platformAdminRouter.get("/me", async (c) => {
  assertAdminOrigin(c);
  const jwtSecret = c.env?.PLATFORM_ADMIN_JWT_SECRET;
  const token = getCookie(c, "__Host-store254_admin_session");

  if (token && jwtSecret) {
    try {
      const payload = await verifySuperAdminJwt(token, jwtSecret);
      if (payload) {
        return c.json({
          success: true,
          authenticated: true,
          user: {
            username: (payload.email as string) || "super-admin",
            role: "SUPER_ADMIN",
          },
        });
      }
    } catch {
      // invalid token
    }
  }

  return c.json({
    success: true,
    authenticated: false,
  });
});

// Super Admin Login (username/password Cloudflare secrets, then HttpOnly session)
platformAdminRouter.post(
  "/login",
  rateLimiter({
    max: 5,
    windowMs: 15 * 60 * 1000,
    binding: "AUTH_STRICT_RATE_LIMITER",
    accountKeyFields: ["username"],
  }),
  zValidator("json", adminLoginSchema),
  async (c) => {
    assertAdminOrigin(c);
    const body = c.req.valid("json");
    const jwtSecret = requireSecret(c.env?.PLATFORM_ADMIN_JWT_SECRET, "PLATFORM_ADMIN_JWT_SECRET");
    const adminUsername = c.env?.PLATFORM_ADMIN_USERNAME;
    const adminPassword = c.env?.PLATFORM_ADMIN_PASSWORD;

    if (!adminUsername || !adminPassword) {
      throw new AppError("Super Admin login is not configured.", 500, "ADMIN_AUTH_NOT_CONFIGURED");
    }

    const [usernameMatches, passwordMatches] = await Promise.all([
      matchesSecret(body.username.toLowerCase(), adminUsername.trim().toLowerCase()),
      matchesSecret(body.password, adminPassword),
    ]);
    if (!usernameMatches || !passwordMatches) {
      throw new AppError("Invalid username or password.", 401, "UNAUTHORIZED_ADMIN");
    }

    const now = Math.floor(Date.now() / 1000);
    const token = await sign(
      {
        sub: "super-admin",
        email: adminUsername.trim(),
        role: "SUPER_ADMIN",
        iss: ADMIN_JWT_ISSUER,
        aud: ADMIN_JWT_AUDIENCE,
        iat: now,
        exp: now + 24 * 60 * 60, // 24 hours
      },
      jwtSecret,
      "HS256"
    );

    setAdminSessionCookie(c, token);

    return c.json({
      success: true,
      message: "Super Admin authenticated successfully.",
      data: {
        username: adminUsername.trim(),
        role: "SUPER_ADMIN",
      },
    });
  }
);

// Super Admin Sign Out
platformAdminRouter.post("/logout", async (c) => {
  assertAdminOrigin(c);
  clearAdminSessionCookie(c);
  return c.json({ success: true, message: "Super Admin signed out successfully." });
});

// ─── Super Admin Authentication Guard for All Subsequent Routes ──────────────
platformAdminRouter.use("*", async (c, next) => {
  assertAdminOrigin(c);

  const jwtSecret = c.env?.PLATFORM_ADMIN_JWT_SECRET;

  const token = getCookie(c, "__Host-store254_admin_session");

  if (token && jwtSecret) {
    try {
      const payload = await verifySuperAdminJwt(token, jwtSecret);
      if (payload) {
        c.set("user", {
          id: (payload.sub as string) || "super-admin",
          tenantId: "platform",
          email: (payload.email as string) || "super-admin@store254.co.ke",
          role: "SUPER_ADMIN" as any,
        });
        return next();
      }
    } catch {
      // Invalid token
    }
  }

  throw new AppError(
    "Super Admin access required. Please sign in with your username and password.",
    401,
    "UNAUTHORIZED_ADMIN"
  );
});

async function readComparisonProducts(db: ReturnType<typeof createDb>, productId?: string) {
  const products = productId
    ? await db.select().from(comparisonProducts).where(eq(comparisonProducts.id, productId))
    : await db.select().from(comparisonProducts).orderBy(desc(comparisonProducts.updatedAt));
  if (products.length === 0) return [];
  const offers = await db
    .select()
    .from(comparisonOffers)
    .where(productId
      ? eq(comparisonOffers.productId, productId)
      : inArray(comparisonOffers.productId, db.select({ id: comparisonProducts.id }).from(comparisonProducts)))
    .orderBy(asc(comparisonOffers.sortOrder), asc(comparisonOffers.price));
  const offersByProduct = new Map<string, typeof offers>();
  for (const offer of offers) {
    const list = offersByProduct.get(offer.productId) || [];
    list.push(offer);
    offersByProduct.set(offer.productId, list);
  }
  return products.map((product) => {
    let imageUrls: string[] = [];
    try { imageUrls = JSON.parse(product.imageUrls || "[]"); } catch { imageUrls = []; }
    if (!Array.isArray(imageUrls)) imageUrls = [];
    if (!imageUrls.length && product.imageUrl) imageUrls = [product.imageUrl];
    const { canonicalKey: _canonical, ...publicFields } = product;
    return { ...publicFields, imageUrls, offers: offersByProduct.get(product.id) || [] };
  });
}

function comparisonSlug(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100) || "product";
}

function adminLocationSlug(value: string): string {
  return value.toLowerCase().trim().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "location";
}

platformAdminRouter.get("/locations", async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const query = c.req.query("q")?.trim() || "";
  const countyId = c.req.query("countyId")?.trim();
  const conditions = [];
  if (countyId) conditions.push(eq(kenyaLocations.countyId, countyId));
  if (query) conditions.push(like(kenyaLocations.name, `%${query.replace(/[%_]/g, "\\$&")}%`));
  const db = createDb(c.env.DB);
  const locations = await db.select({
    id: kenyaLocations.id, name: kenyaLocations.name, slug: kenyaLocations.slug,
    countyId: kenyaLocations.countyId, countyName: kenyaCounties.name,
    constituencyId: kenyaLocations.constituencyId, constituencyName: kenyaConstituencies.name,
    kind: kenyaLocations.kind, latitude: kenyaLocations.latitude, longitude: kenyaLocations.longitude,
  }).from(kenyaLocations)
    .innerJoin(kenyaCounties, eq(kenyaLocations.countyId, kenyaCounties.id))
    .innerJoin(kenyaConstituencies, eq(kenyaLocations.constituencyId, kenyaConstituencies.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(kenyaLocations.name)).limit(50);
  return c.json({ success: true, data: locations });
});

platformAdminRouter.post("/locations", zValidator("json", platformLocationSchema), async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);
  const body = c.req.valid("json");
  const [county] = await db.select().from(kenyaCounties).where(eq(kenyaCounties.id, body.countyId)).limit(1);
  const [constituency] = await db.select().from(kenyaConstituencies).where(and(eq(kenyaConstituencies.id, body.constituencyId), eq(kenyaConstituencies.countyId, body.countyId))).limit(1);
  if (!county || !constituency) throw new AppError("Choose a constituency inside the selected county.", 400);
  const id = `loc-adm-${generateUUID().slice(0, 12)}`;
  const [location] = await db.insert(kenyaLocations).values({
    id, countyId: county.id, constituencyId: constituency.id, name: body.name,
    slug: `${adminLocationSlug(body.name)}-${id.slice(-4)}`, kind: body.kind,
    latitude: body.latitude ?? constituency.centroidLat, longitude: body.longitude ?? constituency.centroidLng,
    source: "MERCHANT", population: 0,
  }).returning();
  await linkNeighborsForNewLocation(db, location);
  return c.json({ success: true, data: { ...location, countyName: county.name, constituencyName: constituency.name } }, 201);
});

platformAdminRouter.patch("/locations/:id", zValidator("json", platformLocationSchema), async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);
  const id = c.req.param("id");
  const body = c.req.valid("json");
  const [existing] = await db.select().from(kenyaLocations).where(eq(kenyaLocations.id, id)).limit(1);
  if (!existing) throw new AppError("Location not found.", 404);
  const [county] = await db.select().from(kenyaCounties).where(eq(kenyaCounties.id, body.countyId)).limit(1);
  const [constituency] = await db.select().from(kenyaConstituencies).where(and(eq(kenyaConstituencies.id, body.constituencyId), eq(kenyaConstituencies.countyId, body.countyId))).limit(1);
  if (!county || !constituency) throw new AppError("Choose a constituency inside the selected county.", 400);
  const [location] = await db.update(kenyaLocations).set({
    name: body.name, slug: `${adminLocationSlug(body.name)}-${id.slice(-4)}`,
    countyId: county.id, constituencyId: constituency.id, kind: body.kind,
    latitude: body.latitude ?? (body.constituencyId === existing.constituencyId ? existing.latitude : constituency.centroidLat),
    longitude: body.longitude ?? (body.constituencyId === existing.constituencyId ? existing.longitude : constituency.centroidLng),
  }).where(eq(kenyaLocations.id, id)).returning();
  await db.update(comparisonOffers).set({
    countyId: county.id,
    countyName: county.name,
    locationName: location.name,
  }).where(eq(comparisonOffers.locationId, id));
  return c.json({ success: true, data: { ...location, countyName: county.name, constituencyName: constituency.name } });
});

function comparisonCategoryValues(body: z.infer<typeof comparisonCategorySchema>, id?: string) {
  const categoryId = id || generateUUID();
  return {
    id: categoryId,
    ...(id ? {} : { createdAt: new Date() }),
    name: body.name,
    slug: `${comparisonSlug(body.name)}-${categoryId.slice(0, 8)}`,
    filters: JSON.stringify(body.filters),
    sortOrder: body.sortOrder,
    updatedAt: new Date(),
  };
}

platformAdminRouter.get("/comparison-categories", async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const rows = await createDb(c.env.DB).select().from(comparisonCategories).orderBy(asc(comparisonCategories.sortOrder), asc(comparisonCategories.name));
  return c.json({ success: true, data: rows.map((row) => ({ ...row, filters: JSON.parse(row.filters || "[]") })) });
});

platformAdminRouter.post("/comparison-categories", zValidator("json", comparisonCategorySchema), async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);
  const body = c.req.valid("json");
  const values = comparisonCategoryValues(body);
  await db.insert(comparisonCategories).values(values);
  return c.json({ success: true, data: { ...values, filters: body.filters } }, 201);
});

platformAdminRouter.patch("/comparison-categories/:id", zValidator("json", comparisonCategorySchema), async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);
  const id = c.req.param("id");
  const [existing] = await db.select({ id: comparisonCategories.id }).from(comparisonCategories).where(eq(comparisonCategories.id, id)).limit(1);
  if (!existing) throw new AppError("Comparison category not found.", 404);
  const body = c.req.valid("json");
  const values = comparisonCategoryValues(body, id);
  await db.update(comparisonCategories).set(values).where(eq(comparisonCategories.id, id));
  return c.json({ success: true, data: { ...values, id, filters: body.filters } });
});

platformAdminRouter.delete("/comparison-categories/:id", async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);
  const id = c.req.param("id");
  const [used] = await db.select({ id: comparisonProducts.id }).from(comparisonProducts).where(eq(comparisonProducts.categoryId, id)).limit(1);
  if (used) throw new AppError("Move products to another category before deleting this category.", 409);
  await db.delete(comparisonCategories).where(eq(comparisonCategories.id, id));
  return c.json({ success: true });
});

platformAdminRouter.post("/mcp", handleComparisonMcp);
platformAdminRouter.get("/mcp", (c) => c.body(null, 405, { Allow: "POST" }));

function comparisonOfferValues(productId: string, offers: z.infer<typeof comparisonOfferSchema>[]) {
  const now = new Date();
  return offers.map((offer, sortOrder) => {
    const coverage = offer.coverage || (offer.offerType === "PHYSICAL" ? "LOCAL" : "GLOBAL");
    return {
    id: generateUUID(),
    productId,
    sellerName: offer.sellerName,
    price: offer.price,
    originalPrice: offer.originalPrice ?? null,
    originalPriceCheckedOn: offer.originalPriceCheckedOn ?? null,
    offerType: offer.offerType,
    delivery: offer.delivery,
    condition: offer.condition,
    coverage,
    countyId: coverage === "LOCAL" ? offer.countyId?.trim() || null : null,
    countyName: coverage === "LOCAL" ? offer.countyName?.trim() || null : null,
    locationId: coverage === "LOCAL" ? offer.locationId?.trim() || null : null,
    locationName: coverage === "LOCAL" ? offer.locationName?.trim() || null : null,
    productUrl: offer.productUrl?.trim() || null,
    address: offer.address?.trim() || null,
    contactPhone: offer.contactPhone?.trim() || null,
    sortOrder,
    createdAt: now,
    updatedAt: now,
    };
  });
}

function comparisonMediaKey(imageUrl: string | null | undefined): string | null {
  const match = String(imageUrl || "").match(/^\/api\/media\/platform\/(comparison-[a-zA-Z0-9-]+\.(?:jpg|png|webp))$/);
  return match ? `platform/${match[1]}` : null;
}

async function deleteComparisonMedia(c: Context<AppEnv>, imageUrl: string | null | undefined): Promise<void> {
  const key = comparisonMediaKey(imageUrl);
  if (!key || !c.env?.MEDIA_BUCKET) return;
  try { await c.env.MEDIA_BUCKET.delete(key); } catch { /* Database writes should not fail if old media cleanup fails. */ }
}

const comparisonMediaBodyLimit = bodyLimit({ maxSize: 6 * 1024 * 1024 });


platformAdminRouter.route("/comparison-product-requests", adminComparisonProductRequestsRouter);
platformAdminRouter.route("/comparison-reviews", adminComparisonReviewsRouter);

platformAdminRouter.get("/comparison-submissions", async (c) => {
  if (!c.env?.DB) throw new AppError("Database binding not initialized.", 500);
  const rows = await createDb(c.env.DB).select({
    id: comparisonSubmissions.id, productId: comparisonSubmissions.productId,
    productTitle: comparisonProducts.title, offerData: comparisonSubmissions.offerData,
    contactEmail: comparisonSubmissions.contactEmail, status: comparisonSubmissions.status,
    createdAt: comparisonSubmissions.createdAt,
  }).from(comparisonSubmissions).innerJoin(comparisonProducts, eq(comparisonSubmissions.productId, comparisonProducts.id))
    .where(eq(comparisonSubmissions.status, "PENDING")).orderBy(desc(comparisonSubmissions.createdAt));
  return c.json({ success: true, data: rows });
});

platformAdminRouter.post("/comparison-submissions/:id/review",
  zValidator("json", z.object({ decision: z.enum(["APPROVE", "REJECT"]) })), async (c) => {
  if (!c.env?.DB) throw new AppError("Database binding not initialized.", 500);
  const db = createDb(c.env.DB);
  const id = c.req.param("id");
  const [submission] = await db.select().from(comparisonSubmissions).where(eq(comparisonSubmissions.id, id)).limit(1);
  if (!submission) return c.json({ success: false, error: { message: "Submission not found." } }, 404);
  if (submission.status !== "PENDING") return c.json({ success: false, error: { message: "Submission already reviewed." } }, 409);
  const now = new Date();
  if (c.req.valid("json").decision === "REJECT") {
    const rejected = await db.update(comparisonSubmissions).set({ status: "REJECTED", reviewedAt: now })
      .where(and(eq(comparisonSubmissions.id, id), eq(comparisonSubmissions.status, "PENDING"))).returning({ id: comparisonSubmissions.id });
    if (!rejected.length) return c.json({ success: false, error: { message: "Submission already reviewed." } }, 409);
  } else {
    const [product] = await db.select({ status: comparisonProducts.status }).from(comparisonProducts)
      .where(eq(comparisonProducts.id, submission.productId)).limit(1);
    if (product?.status !== "PUBLISHED") return c.json({ success: false, error: { message: "Product must be published before approval." } }, 409);
    const offer = comparisonOfferSchema.parse(JSON.parse(submission.offerData));
    const approved = await approveComparisonOffer(c.env.DB, id, submission.productId, offer, now);
    if (!approved) return c.json({ success: false, error: { message: "Submission or product changed. Refresh and try again." } }, 409);
  }
  return c.json({ success: true });
});

platformAdminRouter.get("/comparisons", async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const productId = c.req.query("productId");
  if (productId !== undefined && !productId.trim()) {
    return c.json({ success: false, error: { message: "Product ID is required." } }, 400);
  }
  return c.json({ success: true, data: await readComparisonProducts(createDb(c.env.DB), productId) });
});

async function icecatPreviewIdentity(c: Context<AppEnv>) {
  if (!c.env?.DB || !c.env.MEDIA_BUCKET) throw new AppError("Preview storage unavailable", 503);
  const [product] = await createDb(c.env.DB).select({ brand: comparisonProducts.brand, model: comparisonProducts.model })
    .from(comparisonProducts).where(eq(comparisonProducts.id, c.req.param("id") || "")).limit(1);
  return product;
}

platformAdminRouter.get("/comparisons/:id/icecat-gallery", async (c) => {
  const product = await icecatPreviewIdentity(c);
  c.header("Cache-Control", "private, no-store");
  if (!product) return c.json({success: false}, 404);
  const assets = await readIcecatPreview(c.env.MEDIA_BUCKET!, product);
  return c.json({success: true, data: assets.map(({assetId}) => ({assetId}))});
});

platformAdminRouter.get("/comparisons/:id/icecat-gallery/:asset", async (c) => {
  const product = await icecatPreviewIdentity(c);
  if (!product) return c.text("Not found", 404);
  const media = await readIcecatPreviewImage(c.env.MEDIA_BUCKET!, product, c.req.param("asset"));
  if (!media) return c.text("No staged image", 404, {"Cache-Control":"private, no-store"});
  return new Response(media.bytes, {headers: {"Content-Type": media.type, "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff", "Cross-Origin-Resource-Policy":"same-origin", "X-Robots-Tag":"noindex, nofollow, noai, noimageai"}});
});

platformAdminRouter.post(
  "/comparisons/media",
  rateLimiter({ max: 20, windowMs: 60 * 1000, binding: "SENSITIVE_RATE_LIMITER" }),
  comparisonMediaBodyLimit,
  async (c) => {
    if (!c.env?.MEDIA_BUCKET) throw new AppError("Media storage is not configured or unavailable.", 503, "STORAGE_UNAVAILABLE");
    const formData = await c.req.formData().catch(() => null);
    if (!formData) throw new AppError("Invalid multipart form data.", 400, "INVALID_FORM_DATA");
    const file = formData.get("file");
    if (!file || typeof file !== "object" || typeof (file as Blob).arrayBuffer !== "function") {
      throw new AppError("Choose a product image to upload.", 400, "FILE_REQUIRED");
    }
    const image = file as Blob;
    if (image.size <= 0) throw new AppError("Uploaded image is empty.", 400, "EMPTY_FILE");
    if (image.size > 5 * 1024 * 1024) throw new AppError("Image exceeds the 5 MB maximum size.", 400, "FILE_TOO_LARGE");
    const buffer = await image.arrayBuffer();
    const detectedMime = detectImageMimeFromBytes(new Uint8Array(buffer));
    const extension: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
    if (!detectedMime || !extension[detectedMime]) {
      throw new AppError("Upload a JPEG, PNG, or WebP image.", 400, "UNSUPPORTED_MEDIA_TYPE");
    }
    const originalName = comparisonOriginalName((file as File).name);
    const fileName = comparisonUploadName(originalName, generateUUID(), extension[detectedMime]);
    const key = `platform/${fileName}`;
    await c.env.MEDIA_BUCKET.put(key, buffer, {
      httpMetadata: { contentType: detectedMime, cacheControl: "public, max-age=31536000, immutable" },
      ...(originalName ? { customMetadata: { originalName } } : {}),
    });
    return c.json({
      success: true, data: { url: `/api/media/${key}`, key, originalName, contentType: detectedMime, size: image.size },
    }, 201);
  }
);

platformAdminRouter.post(
  "/comparisons/media/names",
  rateLimiter({ max: 60, windowMs: 60 * 1000, binding: "SENSITIVE_RATE_LIMITER" }),
  bodyLimit({ maxSize: 4096 }),
  zValidator("json", z.object({ urls: z.array(z.string().max(300)).max(5) })),
  async (c) => {
    const bucket = c.env?.MEDIA_BUCKET;
    if (!bucket) return c.json({ success: true, data: [] });
    const entries = await Promise.all([...new Set(c.req.valid("json").urls)].map(async (url) => {
      const key = comparisonMediaKey(url);
      if (!key) return null;
      const object = await bucket.head(key).catch(() => null);
      const name = comparisonOriginalName(object?.customMetadata?.originalName);
      return name ? { url, name } : null;
    }));
    return c.json({ success: true, data: entries.filter(Boolean) });
  }
);

platformAdminRouter.get("/comparisons/sitemap", async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const data = await createDb(c.env.DB).select({ slug: comparisonProducts.slug, updatedAt: comparisonProducts.updatedAt })
    .from(comparisonProducts).where(eq(comparisonProducts.status, "PUBLISHED"));
  return c.json({ success: true, data: data.filter((row) => row.slug) });
});

platformAdminRouter.post("/comparisons", zValidator("json", comparisonProductSchema), async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const body = c.req.valid("json");
  const db = createDb(c.env.DB);
  const id = generateUUID();
  const now = new Date();
  const imageUrls = Array.isArray(body.imageUrls) ? body.imageUrls : [];
  if ([...imageUrls, body.imageUrl ?? ""].some(url => icecatImagePattern.test(url)))
    throw new AppError("Attach staged Open Icecat photos through the authorized publisher tool.", 400);
  const offersInput = Array.isArray(body.offers) ? body.offers : [];
  const identity = comparisonIdentityValues(body);
  const duplicate = await findComparisonDuplicate(db, body.title, identity.canonicalKey);
  if (duplicate) return comparisonDuplicateResponse(c, duplicate);
  const offers = comparisonOfferValues(id, offersInput);
  try {
    await db.batch([db.insert(comparisonProducts).values({
    id,
    title: body.title,
    ...identity,
    description: body.description,
    slug: `${comparisonSlug(body.title)}-${id.slice(0, 8)}`,
    categoryId: body.categoryId || null,
    attributes: JSON.stringify(body.attributes),
    imageUrl: body.imageUrl?.trim() || null,
    imageUrls: JSON.stringify(imageUrls.length ? imageUrls : (body.imageUrl ? [body.imageUrl] : [])),
    marketPrice: body.marketPrice ?? null,
    status: body.status,
    isFeatured: body.isFeatured,
    createdAt: now,
    updatedAt: now,
    }), ...offers.map(offer => db.insert(comparisonOffers).values(offer))]);
  } catch (error) {
    const raced = await findComparisonDuplicate(db, body.title, identity.canonicalKey).catch(() => undefined);
    if (raced) return comparisonDuplicateResponse(c, raced);
    throw error;
  }
  return c.json({ success: true, data: (await readComparisonProducts(db, id))[0] }, 201);
});

function comparisonDuplicateResponse(c: Context<AppEnv>, product: NonNullable<Awaited<ReturnType<typeof findComparisonDuplicate>>>) {
  return c.json({ success: false, error: { code: "DUPLICATE_COMPARISON_PRODUCT",
    message: "This product already exists. Open the existing comparison to add another seller." }, data: { product } }, 409);
}

platformAdminRouter.patch("/comparisons/:id", zValidator("json", comparisonProductSchema), async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);
  const id = c.req.param("id");
  const [existing] = await db.select({ id: comparisonProducts.id, title: comparisonProducts.title,
    canonicalKey: comparisonProducts.canonicalKey, imageUrl: comparisonProducts.imageUrl,
    imageUrls: comparisonProducts.imageUrls, agentImageSources: comparisonProducts.agentImageSources,
  }).from(comparisonProducts).where(eq(comparisonProducts.id, id)).limit(1);
  if (!existing) throw new AppError("Comparison product not found.", 404, "COMPARISON_NOT_FOUND");
  const body = c.req.valid("json");
  const identity = hasComparisonIdentityInput(body) ? comparisonIdentityValues(body) : undefined;
  const canonicalKey = identity ? identity.canonicalKey : existing.canonicalKey;
  const titleChanged = normalizedComparisonTitle(existing.title) !== normalizedComparisonTitle(body.title);
  const identityChanged = canonicalKey !== existing.canonicalKey;
  if (titleChanged || identityChanged) {
    const duplicate = await findComparisonDuplicate(db, body.title, canonicalKey, id, titleChanged);
    if (duplicate) return comparisonDuplicateResponse(c, duplicate);
  }
  const now = new Date();
  const submittedImages = Array.isArray(body.imageUrls) ? body.imageUrls : [];
  const nextImageUrls = submittedImages.length ? submittedImages : (body.imageUrl ? [body.imageUrl] : []);
  if (nextImageUrls.some(url => icecatImagePattern.test(url) && (identityChanged ||
      !storedImageUrls(existing.imageUrls, existing.imageUrl).includes(url))))
    throw new AppError("Existing Open Icecat photos may be removed, but not moved to a different model or added manually.", 400);
  const offers = comparisonOfferValues(id, Array.isArray(body.offers) ? body.offers : []);
  try {
    await db.batch([db.update(comparisonProducts).set({
    title: body.title,
    ...(identity ?? {}),
    description: body.description,
    slug: `${comparisonSlug(body.title)}-${id.slice(0, 8)}`,
    categoryId: body.categoryId || null,
    attributes: JSON.stringify(body.attributes),
    imageUrl: nextImageUrls[0] || null,
    imageUrls: JSON.stringify(nextImageUrls),
    agentImageSources: JSON.stringify(activeImageSources(existing.agentImageSources, nextImageUrls)),
    marketPrice: body.marketPrice ?? null,
    status: body.status,
    isFeatured: body.isFeatured,
    updatedAt: now,
  }).where(eq(comparisonProducts.id, id)),
  db.delete(comparisonOffers).where(eq(comparisonOffers.productId, id)),
  ...offers.map((offer) => db.insert(comparisonOffers).values(offer))]);
  } catch (error) {
    if (titleChanged || identityChanged) {
      const raced = await findComparisonDuplicate(db, body.title, canonicalKey, id, titleChanged).catch(() => undefined);
      if (raced) return comparisonDuplicateResponse(c, raced);
    }
    throw error;
  }
  let previousImageUrls: string[] = [];
  try { previousImageUrls = JSON.parse(existing.imageUrls || "[]"); } catch { previousImageUrls = []; }
  if (!previousImageUrls.length && existing.imageUrl) previousImageUrls = [existing.imageUrl];
  for (const imageUrl of previousImageUrls) if (!nextImageUrls.includes(imageUrl)) await deleteComparisonMedia(c, imageUrl);
  return c.json({ success: true, data: (await readComparisonProducts(db, id))[0] });
});

platformAdminRouter.delete("/comparisons/:id", async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);
  const id = c.req.param("id");
  const [existing] = await db.select({ id: comparisonProducts.id, imageUrl: comparisonProducts.imageUrl, imageUrls: comparisonProducts.imageUrls }).from(comparisonProducts).where(eq(comparisonProducts.id, id)).limit(1);
  if (!existing) throw new AppError("Comparison product not found.", 404, "COMPARISON_NOT_FOUND");
  await db.delete(comparisonProducts).where(eq(comparisonProducts.id, id));
  let imageUrls: string[] = [];
  try { imageUrls = JSON.parse(existing.imageUrls || "[]"); } catch { imageUrls = []; }
  if (!imageUrls.length && existing.imageUrl) imageUrls = [existing.imageUrl];
  for (const imageUrl of imageUrls) await deleteComparisonMedia(c, imageUrl);
  return c.json({ success: true, message: "Comparison product deleted." });
});

// 1. List All Stores (with status filtering and search)
platformAdminRouter.get("/stores", async (c) => {
  const statusFilter = c.req.query("status"); // PENDING, ACTIVE, SUSPENDED
  const search = c.req.query("search");
  const page = Math.max(1, parseInt(c.req.query("page") || "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(c.req.query("limit") || "20", 10)));
  const offset = (page - 1) * limit;

  if (!c.env?.DB) {
    throw new AppError("Database not ready", 500);
  }

  const db = createDb(c.env.DB);

  let query = db
    .select({
      id: tenants.id,
      name: tenants.name,
      subdomain: tenants.subdomain,
      customDomain: tenants.customDomain,
      businessType: tenants.businessType,
      currency: tenants.currency,
      status: tenants.status,
      settings: tenants.settings,
      subscriptionAmount: tenants.subscriptionAmount,
      subscriptionDueAt: tenants.subscriptionDueAt,
      createdAt: tenants.createdAt,
      updatedAt: tenants.updatedAt,
    })
    .from(tenants)
    .orderBy(desc(tenants.createdAt))
    .limit(limit)
    .offset(offset);

  let storeList = await query;

  if (statusFilter) {
    storeList = storeList.filter((s) => s.status === statusFilter.toUpperCase());
  }

  const owners = storeList.length
    ? await db
        .select({
          tenantId: users.tenantId,
          phone: users.phone,
          email: users.email,
          fullName: users.fullName,
        })
        .from(users)
        .where(and(inArray(users.tenantId, storeList.map((store) => store.id)), eq(users.role, "OWNER")))
    : [];
  const ownerByTenant = new Map<string, (typeof owners)[number]>();
  for (const owner of owners) {
    const existing = ownerByTenant.get(owner.tenantId);
    if (!existing || (!cleanContactString(existing.phone) && cleanContactString(owner.phone))) {
      ownerByTenant.set(owner.tenantId, owner);
    }
  }

  let mappedStores = storeList.map((store) => {
    const { settings, ...storeFields } = store;
    const owner = ownerByTenant.get(store.id);
    const contact = extractStoreContact(settings);
    const ownerPhone = cleanContactString(owner?.phone);
    const phone =
      contact.contactPhone || ownerPhone || extractPhoneFromWhatsapp(contact.whatsapp) || null;
    return {
      ...storeFields,
      phone,
      contactPhone: contact.contactPhone,
      whatsapp: contact.whatsapp,
      ownerPhone,
      ownerEmail: owner?.email || contact.contactEmail || null,
      ownerName: owner?.fullName || null,
    };
  });

  if (search) {
    const q = search.trim().toLowerCase();
    const isPhoneLikeQuery = /^[+\d\s()-]{4,}$/.test(search.trim());
    const qRawDigits = search.replace(/\D/g, "");
    const qNormalizedDigits = normalizePhoneDigitsForSearch(search);

    mappedStores = mappedStores.filter((s) => {
      const textMatch = [
        s.name,
        s.subdomain,
        s.customDomain,
        s.ownerName,
        s.ownerEmail,
        s.phone,
        s.contactPhone,
        s.ownerPhone,
        s.whatsapp,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q));
      if (textMatch) return true;
      if (!isPhoneLikeQuery) return false;
      const phoneDigits = [s.phone, s.contactPhone, s.ownerPhone, s.whatsapp]
        .filter(Boolean)
        .flatMap((val) => {
          const raw = String(val).replace(/\D/g, "");
          const norm = normalizePhoneDigitsForSearch(val);
          return [raw, norm].filter(Boolean);
        });
      return phoneDigits.some(
        (digits) =>
          (qRawDigits && digits.includes(qRawDigits)) ||
          (qNormalizedDigits && digits.includes(qNormalizedDigits))
      );
    });
  }

  return c.json({
    success: true,
    data: mappedStores,
    pagination: {
      page,
      limit,
      count: mappedStores.length,
    },
  });
});

// 2. Get Single Store Details & Metrics
platformAdminRouter.get("/stores/:id", async (c) => {
  const storeId = c.req.param("id");
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);

  const [store] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, storeId))
    .limit(1);

  if (!store) {
    throw new AppError("Store not found.", 404, "STORE_NOT_FOUND");
  }

  // Fetch store owner details
  const [owner] = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      phone: users.phone,
      role: users.role,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(and(eq(users.tenantId, store.id), eq(users.role, "OWNER")))
    .limit(1);

  // Fetch payment configuration status
  const [paymentConfig] = await db
    .select({
      provider: tenantPaymentConfigs.provider,
      isEnabled: tenantPaymentConfigs.isEnabled,
      shortcodeType: tenantPaymentConfigs.shortcodeType,
      shortcode: tenantPaymentConfigs.shortcode,
      isSandbox: tenantPaymentConfigs.isSandbox,
      updatedAt: tenantPaymentConfigs.updatedAt,
    })
    .from(tenantPaymentConfigs)
    .where(eq(tenantPaymentConfigs.tenantId, store.id))
    .limit(1);

  // Counts
  const itemList = await db
    .select({ id: items.id })
    .from(items)
    .where(eq(items.tenantId, store.id));
  const orderList = await db
    .select({ id: orders.id, total: orders.totalAmount, status: orders.status })
    .from(orders)
    .where(eq(orders.tenantId, store.id));

  const contact = extractStoreContact(store.settings);
  const ownerPhone = cleanContactString(owner?.phone);

  return c.json({
    success: true,
    data: {
      store,
      owner,
      contact: {
        phone:
          contact.contactPhone || ownerPhone || extractPhoneFromWhatsapp(contact.whatsapp) || null,
        contactPhone: contact.contactPhone,
        ownerPhone,
        whatsapp: contact.whatsapp,
        email: owner?.email || contact.contactEmail || null,
      },
      paymentConfig: paymentConfig || { isEnabled: false, status: "NOT_CONFIGURED" },
      metrics: {
        totalItems: itemList.length,
        totalOrders: orderList.length,
        paidOrders: orderList.filter((o) => o.status === "PAID").length,
      },
    },
  });
});

// 3. Activate a Pending Store (Super Admin Approval)
platformAdminRouter.patch("/stores/:id/activate", async (c) => {
  const storeId = c.req.param("id");
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);

  const [store] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, storeId))
    .limit(1);

  if (!store) {
    throw new AppError("Store not found.", 404, "STORE_NOT_FOUND");
  }

  // Update status to ACTIVE
  await db
    .update(tenants)
    .set({
      status: "ACTIVE",
      subscriptionDueAt: store.subscriptionDueAt || new Date(),
      updatedAt: new Date(),
    })
    .where(eq(tenants.id, store.id));

  // Find owner to send confirmation email
  const [owner] = await db
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.tenantId, store.id), eq(users.role, "OWNER")))
    .limit(1);

  const primaryDomain = c.env?.PRIMARY_DOMAIN || "store254.co.ke";

  if (owner) {
    await EmailService.sendStoreActivated({
      to: owner.email,
      storeName: store.name,
      subdomain: store.subdomain,
      primaryDomain,
      apiKey: c.env?.RESEND_API_KEY,
      smtp: EmailService.smtpFromEnv(c.env),
    });
  }

  return c.json({
    success: true,
    message: `Store "${store.name}" has been approved and activated! Notification email sent.`,
    data: {
      id: store.id,
      name: store.name,
      subdomain: store.subdomain,
      status: "ACTIVE",
      storeUrl: `https://${store.subdomain}.${primaryDomain}`,
    },
  });
});

// 4. Deactivate / Suspend Store (Policy Violations / Non-payment)
platformAdminRouter.patch("/stores/:id/deactivate", async (c) => {
  const storeId = c.req.param("id");
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);

  const [store] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, storeId))
    .limit(1);

  if (!store) {
    throw new AppError("Store not found.", 404, "STORE_NOT_FOUND");
  }

  await db
    .update(tenants)
    .set({
      status: "SUSPENDED",
      updatedAt: new Date(),
    })
    .where(eq(tenants.id, store.id));

  return c.json({
    success: true,
    message: `Store "${store.name}" has been suspended. Storefront and API access disabled.`,
    data: {
      id: store.id,
      status: "SUSPENDED",
    },
  });
});

// Reactivate a previously suspended storefront (separate from first approval).
platformAdminRouter.patch("/stores/:id/reactivate", async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);
  const [store] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, c.req.param("id")))
    .limit(1);

  if (!store) throw new AppError("Store not found.", 404, "STORE_NOT_FOUND");
  if (store.status !== "SUSPENDED") {
    throw new AppError("Only suspended stores can be reactivated.", 409, "STORE_NOT_SUSPENDED");
  }

  await db.update(tenants)
    .set({ status: "ACTIVE", updatedAt: new Date() })
    .where(and(eq(tenants.id, store.id), eq(tenants.status, "SUSPENDED")));

  const [owner] = await db
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.tenantId, store.id), eq(users.role, "OWNER")))
    .limit(1);
  const primaryDomain = c.env?.PRIMARY_DOMAIN || "store254.co.ke";
  if (owner) {
    await EmailService.sendStoreActivated({
      to: owner.email,
      storeName: store.name,
      subdomain: store.subdomain,
      primaryDomain,
      apiKey: c.env?.RESEND_API_KEY,
      smtp: EmailService.smtpFromEnv(c.env),
    });
  }

  return c.json({
    success: true,
    message: `Store "${store.name}" has been reactivated.`,
    data: { id: store.id, name: store.name, status: "ACTIVE", storeUrl: `https://${store.subdomain}.${primaryDomain}` },
  });
});

platformAdminRouter.patch("/stores/:id/billing/trial", async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);
  const [store] = await db.select().from(tenants).where(eq(tenants.id, c.req.param("id"))).limit(1);
  if (!store) throw new AppError("Store not found.", 404, "STORE_NOT_FOUND");
  if (store.status !== "ACTIVE") throw new AppError("A free month can only be added to an active store.", 409, "STORE_NOT_ACTIVE");

  const now = new Date();
  const base = store.subscriptionDueAt && store.subscriptionDueAt > now ? store.subscriptionDueAt : now;
  const trialEnd = new Date(base);
  const dayOfMonth = trialEnd.getUTCDate();
  trialEnd.setUTCDate(1);
  trialEnd.setUTCMonth(trialEnd.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(trialEnd.getUTCFullYear(), trialEnd.getUTCMonth() + 1, 0)).getUTCDate();
  trialEnd.setUTCDate(Math.min(dayOfMonth, lastDay));
  await db.update(tenants).set({ subscriptionDueAt: trialEnd, updatedAt: now }).where(eq(tenants.id, store.id));
  return c.json({ success: true, message: `One free month has been added for ${store.name}.`, data: { id: store.id, subscriptionDueAt: trialEnd } });
});

platformAdminRouter.patch("/stores/:id/billing/price", zValidator("json", storeBillingPriceSchema), async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const { amount } = c.req.valid("json");
  const db = createDb(c.env.DB);
  const [store] = await db.select({ id: tenants.id, name: tenants.name })
    .from(tenants)
    .where(eq(tenants.id, c.req.param("id")))
    .limit(1);
  if (!store) throw new AppError("Store not found.", 404, "STORE_NOT_FOUND");

  await db.update(tenants)
    .set({ subscriptionAmount: amount, updatedAt: new Date() })
    .where(eq(tenants.id, store.id));

  return c.json({
    success: true,
    message: amount
      ? `Monthly price for "${store.name}" set to KES ${amount.toLocaleString("en-KE")}.`
      : `Custom price cleared for "${store.name}". It will use the default platform fee if configured.`,
    data: { id: store.id, subscriptionAmount: amount },
  });
});

platformAdminRouter.get("/billing/settings", async (c) => {
  const darajaConfigured = Boolean(
    c.env?.MPESA_CONSUMER_KEY && c.env?.MPESA_CONSUMER_SECRET &&
    c.env?.MPESA_PASSKEY && c.env?.MPESA_SHORTCODE
  );
  const darajaMode = c.env?.MPESA_IS_SANDBOX === "true" ? "SANDBOX" : "PRODUCTION";

  let settings: { amount: number | null; shortcodeType: string } | undefined;
  let warning: string | undefined;

  if (c.env?.DB) {
    try {
      const db = createDb(c.env.DB);
      [settings] = await db
        .select({
          amount: platformBillingSettings.amount,
          shortcodeType: platformBillingSettings.shortcodeType,
        })
        .from(platformBillingSettings)
        .where(eq(platformBillingSettings.id, "platform"))
        .limit(1);
    } catch (err) {
      const msg = `${err instanceof Error ? err.message : String(err ?? "")}`;
      warning = /exceeded D1's free tier|daily row (?:read|write) limit/i.test(msg)
        ? "Cloudflare D1 free-tier daily limit reached (resets at 00:00 UTC). Showing Worker Daraja config only."
        : "Saved billing amount is temporarily unavailable from database.";
      console.warn("[Admin Billing] Settings DB query failed:", msg);
    }
  }

  return c.json({
    success: true,
    data: {
      amount: settings?.amount && settings.amount > 0 ? settings.amount : null,
      intervalMonths: 1,
      shortcodeType: settings?.shortcodeType || "PAYBILL",
      darajaConfigured,
      darajaMode,
      ...(warning ? { warning } : {}),
    },
  });
});

platformAdminRouter.put("/billing/settings", zValidator("json", platformBillingSettingsSchema), async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const { amount, shortcodeType } = c.req.valid("json");
  const db = createDb(c.env.DB);
  await db.insert(platformBillingSettings).values({
    id: "platform", amount, intervalMonths: 1, shortcodeType, updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: platformBillingSettings.id,
    set: { amount, intervalMonths: 1, shortcodeType, updatedAt: new Date() },
  });

  return c.json({
    success: true,
    message: "Platform billing settings saved.",
    data: { amount: amount > 0 ? amount : null, intervalMonths: 1, shortcodeType },
  });
});

// 5. Amend Store Subdomain (Super Admin)
platformAdminRouter.patch(
  "/stores/:id/subdomain",
  zValidator("json", amendSubdomainSchema),
  async (c) => {
    const storeId = c.req.param("id");
    const { subdomain: rawSubdomain } = c.req.valid("json");
    if (!c.env?.DB) throw new AppError("Database not ready", 500);

    const cleaned = sanitizeSubdomain(rawSubdomain);
    if (!cleaned) {
      throw new AppError(
        "Subdomain is reserved or invalid. Use 2-32 lowercase letters, numbers, or internal hyphens.",
        400,
        "INVALID_SUBDOMAIN"
      );
    }

    const db = createDb(c.env.DB);
    const [store] = await db
      .select({ id: tenants.id, name: tenants.name, subdomain: tenants.subdomain })
      .from(tenants)
      .where(eq(tenants.id, storeId))
      .limit(1);

    if (!store) {
      throw new AppError("Store not found.", 404, "STORE_NOT_FOUND");
    }

    if (store.subdomain === cleaned) {
      return c.json({
        success: true,
        message: `Subdomain is already "${cleaned}.store254.co.ke".`,
        data: { id: store.id, name: store.name, subdomain: cleaned, previousSubdomain: store.subdomain },
      });
    }

    const [conflict] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(and(eq(tenants.subdomain, cleaned), ne(tenants.id, storeId)))
      .limit(1);

    if (conflict) {
      throw new AppError(
        `Subdomain "${cleaned}" is already claimed by another business.`,
        409,
        "SUBDOMAIN_TAKEN"
      );
    }

    await db
      .update(tenants)
      .set({ subdomain: cleaned, updatedAt: new Date() })
      .where(eq(tenants.id, storeId));

    return c.json({
      success: true,
      message: `Subdomain for "${store.name}" updated to ${cleaned}.store254.co.ke.`,
      data: {
        id: store.id,
        name: store.name,
        subdomain: cleaned,
        previousSubdomain: store.subdomain,
      },
    });
  }
);

// 6. Delete Store (Permanent Cascade + R2 Media Purge)
platformAdminRouter.delete("/stores/:id", async (c) => {
  const storeId = c.req.param("id");
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);

  const [store] = await db
    .select({ id: tenants.id, name: tenants.name, subdomain: tenants.subdomain })
    .from(tenants)
    .where(eq(tenants.id, storeId))
    .limit(1);

  if (!store) {
    throw new AppError("Store not found.", 404, "STORE_NOT_FOUND");
  }

  // Deleting tenant cascades to all categories, items, orders, users, and payments
  await db.delete(tenants).where(eq(tenants.id, storeId));

  // Best-effort purge of tenant's uploaded R2 media assets
  if (c.env?.MEDIA_BUCKET) {
    try {
      let cursor: string | undefined;
      do {
        const listed = await c.env.MEDIA_BUCKET.list({ prefix: `${storeId}/`, cursor });
        const keys = listed.objects.map((obj) => obj.key);
        if (keys.length > 0) {
          await c.env.MEDIA_BUCKET.delete(keys);
        }
        cursor = listed.truncated ? listed.cursor : undefined;
      } while (cursor);
    } catch {
      // Do not fail store deletion response if R2 cleanup partially fails
    }
  }

  return c.json({
    success: true,
    message: `Store "${store.name}" (${store.subdomain}.store254.co.ke) and all associated data permanently deleted.`,
  });
});

// 6. Platform Overview & Metrics
platformAdminRouter.get("/stats", async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);

  const allStores = await db.select({ status: tenants.status }).from(tenants);
  const allOrders = await db
    .select({ totalAmount: orders.totalAmount, status: orders.status })
    .from(orders);

  const pendingStores = allStores.filter((s) => s.status === "PENDING").length;
  const activeStores = allStores.filter((s) => s.status === "ACTIVE").length;
  const suspendedStores = allStores.filter((s) => s.status === "SUSPENDED").length;

  const paidOrders = allOrders.filter((o) => o.status === "PAID");
  const platformGMV = paidOrders.reduce((sum, o) => sum + o.totalAmount, 0);

  return c.json({
    success: true,
    data: {
      stores: {
        total: allStores.length,
        pendingApproval: pendingStores,
        active: activeStores,
        suspended: suspendedStores,
      },
      orders: {
        totalOrders: allOrders.length,
        completedOrders: paidOrders.length,
        platformGMV_KES: platformGMV,
      },
    },
  });
});

// One-time super-admin-only migration for legacy plaintext merchant credentials.
// It is safe to run repeatedly; already encrypted values remain unchanged.
platformAdminRouter.post("/maintenance/encrypt-payment-configs", async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const secret = requireSecret(
    c.env?.PAYMENT_CONFIG_ENCRYPTION_KEY,
    "PAYMENT_CONFIG_ENCRYPTION_KEY"
  );
  const db = createDb(c.env.DB);
  const configs = await db.select().from(tenantPaymentConfigs);
  let updated = 0;

  for (const config of configs) {
    const encrypted = await encryptPaymentConfig(config, secret);
    const changed =
      encrypted.passkey !== config.passkey ||
      encrypted.consumerKey !== config.consumerKey ||
      encrypted.consumerSecret !== config.consumerSecret;
    if (!changed) continue;

    await db
      .update(tenantPaymentConfigs)
      .set({
        passkey: encrypted.passkey,
        consumerKey: encrypted.consumerKey,
        consumerSecret: encrypted.consumerSecret,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(tenantPaymentConfigs.id, config.id),
          eq(tenantPaymentConfigs.tenantId, config.tenantId)
        )
      );
    updated++;
  }

  return c.json({
    success: true,
    data: { encryptedConfigurations: updated },
  });
});

const takedownActionSchema = z.object({
  suspendStore: z.boolean().optional().default(false),
  resolutionNotes: z.string().trim().max(500).optional(),
});

const dismissReportSchema = z.object({
  resolutionNotes: z.string().trim().max(500).optional(),
});

const directMediaTakedownSchema = z.object({
  reportedImageUrl: z.string().trim().min(3, "Image URL is required").max(1000),
  storeSubdomain: z.string().trim().max(64).optional(),
  suspendStore: z.boolean().optional().default(false),
  resolutionNotes: z.string().trim().max(500).optional(),
});

// 7. Copyright Reports & Image Takedowns (Super Admin Moderation)
platformAdminRouter.get("/copyright-reports", async (c) => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);
  const statusFilter = (c.req.query("status") || "ALL").toUpperCase();

  const allReports = await db
    .select()
    .from(copyrightReports)
    .orderBy(desc(copyrightReports.createdAt))
    .limit(500);

  const counts = {
    all: allReports.length,
    open: allReports.filter((r) => r.status === "OPEN").length,
    takenDown: allReports.filter((r) => r.status === "TAKEN_DOWN").length,
    dismissed: allReports.filter((r) => r.status === "DISMISSED").length,
  };

  const filtered =
    statusFilter === "OPEN" || statusFilter === "TAKEN_DOWN" || statusFilter === "DISMISSED"
      ? allReports.filter((r) => r.status === statusFilter)
      : allReports;

  const tenantIds = Array.from(
    new Set(filtered.map((r) => r.tenantId).filter((id): id is string => Boolean(id)))
  );
  const tenantRows =
    tenantIds.length > 0
      ? await db
          .select({
            id: tenants.id,
            name: tenants.name,
            subdomain: tenants.subdomain,
            status: tenants.status,
            settings: tenants.settings,
          })
          .from(tenants)
          .where(inArray(tenants.id, tenantIds))
      : [];
  const tenantMap = new Map(tenantRows.map((t) => [t.id, t]));

  const ownerRows =
    tenantIds.length > 0
      ? await db
          .select({
            tenantId: users.tenantId,
            phone: users.phone,
          })
          .from(users)
          .where(and(inArray(users.tenantId, tenantIds), eq(users.role, "OWNER")))
      : [];
  const ownerPhoneByTenant = new Map<string, string>();
  for (const owner of ownerRows) {
    const cleaned = cleanContactString(owner.phone);
    if (cleaned && !ownerPhoneByTenant.has(owner.tenantId)) {
      ownerPhoneByTenant.set(owner.tenantId, cleaned);
    }
  }

  const data = filtered.map((r) => {
    const store = r.tenantId ? tenantMap.get(r.tenantId) : null;
    const storeContact = store ? extractStoreContact(store.settings) : null;
    const ownerPhone = r.tenantId ? ownerPhoneByTenant.get(r.tenantId) || null : null;
    const storePhone =
      storeContact?.contactPhone ||
      ownerPhone ||
      extractPhoneFromWhatsapp(storeContact?.whatsapp || null) ||
      null;
    return {
      ...r,
      storeName: store?.name || null,
      storeSubdomain: r.storeSubdomain || store?.subdomain || null,
      storeStatus: store?.status || null,
      storePhone,
      storeWhatsapp: storeContact?.whatsapp || null,
    };
  });

  return c.json({
    success: true,
    data,
    counts,
  });
});

platformAdminRouter.post(
  "/copyright-reports/:id/takedown",
  zValidator("json", takedownActionSchema),
  async (c) => {
    if (!c.env?.DB) throw new AppError("Database not ready", 500);
    const reportId = c.req.param("id");
    const body = c.req.valid("json");
    const db = createDb(c.env.DB);

    const [report] = await db
      .select()
      .from(copyrightReports)
      .where(eq(copyrightReports.id, reportId))
      .limit(1);

    if (!report) {
      throw new AppError("Copyright report not found.", 404, "REPORT_NOT_FOUND");
    }

    const result = await executeImageTakedown(db, c.env.MEDIA_BUCKET, {
      reportedImageUrl: report.reportedImageUrl,
      tenantIdHint: report.tenantId,
      itemIdHint: report.itemId,
      suspendStore: body.suspendStore,
      reasonNote: body.resolutionNotes || report.reason,
      reportId: report.id,
    });

    const now = new Date();
    const note =
      body.resolutionNotes ||
      `Removed image from ${result.itemsUpdated} item(s) and ${result.settingsCleared} store branding field(s)${
        result.r2Deleted ? " + purged R2 file" : ""
      }${result.storeSuspended ? " + suspended store" : ""}.`;

    await db
      .update(copyrightReports)
      .set({
        status: "TAKEN_DOWN",
        resolutionNotes: note,
        resolvedBy: "SUPER_ADMIN",
        resolvedAt: now,
      })
      .where(eq(copyrightReports.id, reportId));

    return c.json({
      success: true,
      message: note,
      data: { reportId, ...result },
    });
  }
);

platformAdminRouter.post(
  "/copyright-reports/:id/dismiss",
  zValidator("json", dismissReportSchema),
  async (c) => {
    if (!c.env?.DB) throw new AppError("Database not ready", 500);
    const reportId = c.req.param("id");
    const body = c.req.valid("json");
    const db = createDb(c.env.DB);

    const [report] = await db
      .select({ id: copyrightReports.id })
      .from(copyrightReports)
      .where(eq(copyrightReports.id, reportId))
      .limit(1);

    if (!report) {
      throw new AppError("Copyright report not found.", 404, "REPORT_NOT_FOUND");
    }

    await db
      .update(copyrightReports)
      .set({
        status: "DISMISSED",
        resolutionNotes: body.resolutionNotes || "Dismissed after Super Admin review.",
        resolvedBy: "SUPER_ADMIN",
        resolvedAt: new Date(),
      })
      .where(eq(copyrightReports.id, reportId));

    return c.json({
      success: true,
      message: "Copyright report marked as dismissed.",
    });
  }
);

platformAdminRouter.post(
  "/media/takedown",
  zValidator("json", directMediaTakedownSchema),
  async (c) => {
    if (!c.env?.DB) throw new AppError("Database not ready", 500);
    const body = c.req.valid("json");
    const db = createDb(c.env.DB);

    let tenantIdHint: string | null = null;
    if (body.storeSubdomain) {
      const cleaned = sanitizeSubdomain(body.storeSubdomain);
      if (cleaned) {
        const [tenantRow] = await db
          .select({ id: tenants.id })
          .from(tenants)
          .where(eq(tenants.subdomain, cleaned))
          .limit(1);
        tenantIdHint = tenantRow?.id || null;
      }
    }

    const result = await executeImageTakedown(db, c.env.MEDIA_BUCKET, {
      reportedImageUrl: body.reportedImageUrl,
      tenantIdHint,
      suspendStore: body.suspendStore,
      reasonNote: body.resolutionNotes || "Direct Super Admin copyright takedown.",
    });

    const mediaRef = extractMediaReference(body.reportedImageUrl);
    const openReports = await db
      .select()
      .from(copyrightReports)
      .where(eq(copyrightReports.status, "OPEN"));

    const now = new Date();
    for (const openRep of openReports) {
      if (matchesReportedImage(openRep.reportedImageUrl, body.reportedImageUrl, mediaRef)) {
        await db
          .update(copyrightReports)
          .set({
            status: "TAKEN_DOWN",
            resolutionNotes: body.resolutionNotes || "Resolved via direct Super Admin image takedown.",
            resolvedBy: "SUPER_ADMIN",
            resolvedAt: now,
          })
          .where(eq(copyrightReports.id, openRep.id));
      }
    }

    return c.json({
      success: true,
      message: `Image takedown executed (${result.itemsUpdated} item(s) updated, ${result.settingsCleared} branding field(s) cleared${
        result.r2Deleted ? ", R2 object deleted" : ""
      }${result.storeSuspended ? ", store suspended" : ""}).`,
      data: result,
    });
  }
);
