import { refreshPublishedSellerPrices } from "./modules/platform/comparison-price-refresh";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { eq } from "drizzle-orm";
import type { AppEnv } from "./types/context";
import { SECURITY_LIMITS } from "./config/constants";
import { createDb } from "./db";
import { kenyaLocations } from "./db/schema/kenya-locations";

// Security Frameworks
import { enterpriseSecurityHeaders } from "./security/headers";
import { multiTenantCors } from "./security/cors";
import { rateLimiter } from "./security/rate-limiter";
import { globalErrorHandler, notFoundHandler } from "./security/error-handler";

// Middlewares
import { requestIdMiddleware } from "./middlewares/request-id.middleware";
import { tenantMiddleware } from "./middlewares/tenant.middleware";

// Feature Modules
import { platformRouter, sanitizePublicTenantSettings } from "./modules/platform/platform.routes";
import { getStaticLocationById } from "./modules/platform/kenya-static-data";
import { resolveStorePinCoords } from "./modules/platform/locations.service";
import { platformAdminRouter } from "./modules/platform/admin.routes";
import { comparisonOAuth, comparisonOAuthPaths, isComparisonOAuthOrigin } from "./modules/platform/comparison-oauth";
import { authRouter } from "./modules/auth/auth.routes";
import { googleGatewayRouter } from "./modules/auth/google-gateway.routes";
import { categoriesRouter } from "./modules/catalog/categories.routes";
import { attributesRouter } from "./modules/catalog/attributes.routes";
import { itemsRouter } from "./modules/catalog/items.routes";
import { reviewsRouter } from "./modules/catalog/reviews.routes";
import { filtersRouter } from "./modules/filters/filters.routes";
import { ordersRouter } from "./modules/orders/orders.routes";
import { paymentSettingsRouter } from "./modules/payments/settings.routes";
import { mpesaRouter } from "./modules/payments/mpesa.routes";
import { isSafeMediaSegment, tenantSettingsRouter } from "./modules/tenant/tenant.routes";
import { tenantBillingRouter } from "./modules/tenant/billing.routes";
import { inquiriesRouter } from "./modules/tenant/inquiries.routes";
import { seoPlatformRouter, seoTenantRouter } from "./modules/seo/seo.routes";

const app = new Hono<AppEnv>();

const defaultBodyLimit = bodyLimit({
  maxSize: SECURITY_LIMITS.MAX_BODY_BYTES,
  onError: (c) =>
    c.json(
      {
        success: false,
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "Request payload exceeds the 1 MB maximum size.",
        },
      },
      413
    ),
});

// 1. Global Correlation ID & Request Tracking
app.use("*", requestIdMiddleware());

// 2. OWASP-Grade Enterprise Security Headers
app.use("*", enterpriseSecurityHeaders());

// 3. Dynamic Multi-Tenant CORS Engine
app.use("*", multiTenantCors());

// 4. Global Anti-Abuse Rate Limiter
app.use("*", rateLimiter());

// Retire new checkout/store creation, but retain historical order reads and payment callbacks.
const retiredMarketplaceWrites = new Set([
  "/api/platform/register-store", "/api/platform/marketplace/checkout", "/api/orders/checkout",
  "/api/platform/single-items", "/api/platform/single-items/media",
]);
app.use("*", async (c, next) => {
  if (c.req.method === "POST" && retiredMarketplaceWrites.has(c.req.path.replace(/\/+$/, ""))) {
    c.header("Cache-Control", "no-store");
    return c.json({ success: false, error: { code: "LEGACY_MARKETPLACE_RETIRED", message: "Store254 now compares seller offers. Contact a seller or add an offer on Store254.co.ke." } }, 410);
  }
  return next();
});

// 5. Global Request Body Size Limit (1 MB default; media upload route enforces 6 MB)
app.use("*", async (c, next) => {
  if (c.req.path === "/api/store/settings/media") {
    return next();
  }
  return defaultBodyLimit(c, next);
});

// 6. Global Error & 404 Handlers
app.onError(globalErrorHandler);
app.notFound(notFoundHandler);

// -------------------------------------------------------------
// Root Platform Endpoints (Public platform, no tenant needed)
// -------------------------------------------------------------

// API Root Status
app.get("/", (c) => {
  return c.json({
    service: "store254-backend-api",
    version: "1.0.0",
    status: "online",
    environment: c.env?.ENVIRONMENT || "production",
    timestamp: new Date().toISOString(),
  });
});

app.get("/health", (c) => {
  return c.json({
    status: "ok",
    service: "store254-engine",
    environment: c.env?.ENVIRONMENT || "production",
    timestamp: new Date().toISOString(),
  });
});

for (const path of comparisonOAuthPaths) {
  app.all(path, (c) => {
    if (!isComparisonOAuthOrigin(c.req.url)) return c.text("Not found.", 404);
    if (!c.env.OAUTH_KV) return c.text("Store254 agent authorization unavailable.", 503);
    return comparisonOAuth.fetch(c.req.raw, c.env, c.executionCtx as Parameters<typeof comparisonOAuth.fetch>[2]);
  });
}

// Platform registration, landing page, SEO discovery, and superadmin management
app.route("/api/platform/admin", platformAdminRouter);
app.route("/api/platform", seoPlatformRouter);
app.route("/api/platform", platformRouter);
app.route("/auth/google", googleGatewayRouter);

// Public Safaricom M-Pesa Callback Webhook (Not tied to a single tenant subdomain)
app.route("/api/payments/mpesa", mpesaRouter);

// Public R2 Media Serving Endpoint
app.get("/api/media/:tenantId/:fileName", async (c) => {
  const tenantId = c.req.param("tenantId");
  const fileName = c.req.param("fileName");
  if (!isSafeMediaSegment(tenantId) || !isSafeMediaSegment(fileName)) {
    return c.json(
      {
        success: false,
        error: { code: "INVALID_MEDIA_PATH", message: "Invalid media path." },
      },
      400
    );
  }
  if (!c.env?.MEDIA_BUCKET) {
    return c.json({ success: false, message: "Media storage not configured" }, 404);
  }
  const key = `${tenantId}/${fileName}`;
  const ifNoneMatch = c.req.header("if-none-match");
  const edgeCache = (caches as unknown as { default?: Cache }).default;
  const cacheKey = new Request(`https://media-cache.internal/v2/${key}`, { method: "GET" });

  if (edgeCache) {
    const cached = await edgeCache.match(cacheKey);
    if (cached && cached.status === 200 && cached.headers.get("content-length") !== "0") {
      const cachedEtag = cached.headers.get("etag");
      if (ifNoneMatch && cachedEtag && ifNoneMatch === cachedEtag) {
        return new Response(null, { status: 304, headers: new Headers(cached.headers) });
      }
      return new Response(c.req.method === "HEAD" ? null : cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers: new Headers(cached.headers),
      });
    }
  }

  const object = await c.env.MEDIA_BUCKET.get(key);
  if (!object) {
    return c.json({ success: false, message: "Media file not found" }, 404);
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "public, max-age=31536000, immutable");
  headers.set("x-content-type-options", "nosniff");
  headers.set("cross-origin-resource-policy", "cross-origin");
  headers.set("access-control-allow-origin", "*");
  headers.set("accept-ranges", "bytes");
  if (typeof object.size === "number") {
    headers.set("content-length", String(object.size));
  }

  if (ifNoneMatch && ifNoneMatch === object.httpEtag) {
    return new Response(null, { status: 304, headers });
  }

  const response = new Response(object.body, { headers });
  if (edgeCache && c.req.method === "GET") {
    c.executionCtx?.waitUntil?.(edgeCache.put(cacheKey, response.clone()));
  }
  if (c.req.method === "HEAD") {
    return new Response(null, { status: 200, headers });
  }
  return response;
});

// -------------------------------------------------------------
// Tenant-Scoped Endpoints (Requires Subdomain or X-Tenant-Slug)
// -------------------------------------------------------------
const tenantScope = new Hono<AppEnv>();
tenantScope.use("*", tenantMiddleware({ required: true }));

// Storefront public metadata
tenantScope.get("/store", async (c) => {
  const tenant = c.get("tenant")!;
  const settingsLoc =
    tenant.settings &&
    typeof tenant.settings.location === "object" &&
    tenant.settings.location !== null
      ? (tenant.settings.location as Record<string, unknown>)
      : null;
  const effectiveLocationId =
    tenant.locationId ||
    (typeof settingsLoc?.locationId === "string" ? settingsLoc.locationId : null);
  const effectiveLocationLabel =
    tenant.locationLabel ||
    (typeof settingsLoc?.locationLabel === "string" ? settingsLoc.locationLabel : null);

  let fallbackLoc: { latitude: number; longitude: number; name: string } | null =
    effectiveLocationId ? getStaticLocationById(effectiveLocationId) || null : null;

  if (!fallbackLoc && effectiveLocationId && c.env?.DB) {
    try {
      const db = createDb(c.env.DB);
      const [dbLoc] = await db
        .select({
          latitude: kenyaLocations.latitude,
          longitude: kenyaLocations.longitude,
          name: kenyaLocations.name,
        })
        .from(kenyaLocations)
        .where(eq(kenyaLocations.id, effectiveLocationId))
        .limit(1);
      if (dbLoc) fallbackLoc = dbLoc;
    } catch {
      fallbackLoc = null;
    }
  }

  c.header("Cache-Control", "no-cache, no-store, must-revalidate");
  return c.json({
    success: true,
    data: {
      ...tenant,
      settings: sanitizePublicTenantSettings(tenant.settings),
      locationCoords: resolveStorePinCoords(
        {
          locationId: effectiveLocationId,
          locationLabel: effectiveLocationLabel,
          settings: tenant.settings,
        },
        fallbackLoc
      ),
    },
  });
});

// Store Profile & Custom Domain Management (Owners/Admins)
tenantScope.route("/seo", seoTenantRouter);
tenantScope.route("/store/settings", tenantSettingsRouter);
tenantScope.route("/store/inquiries", inquiriesRouter);
tenantScope.route("/billing", tenantBillingRouter);

// Tenant Sub-routes
tenantScope.route("/auth", authRouter);
tenantScope.route("/categories", categoriesRouter);
tenantScope.route("/attributes", attributesRouter);
tenantScope.route("/items", itemsRouter);
tenantScope.route("/items", reviewsRouter);
tenantScope.route("/filters", filtersRouter);
tenantScope.route("/orders", ordersRouter);
tenantScope.route("/payments/settings", paymentSettingsRouter);

app.route("/api", tenantScope);

export default Object.assign(app, {
  async scheduled(_controller: ScheduledController, env: AppEnv["Bindings"]) {
    if (env.ENVIRONMENT === "production") await refreshPublishedSellerPrices(env.DB);
  },
});
