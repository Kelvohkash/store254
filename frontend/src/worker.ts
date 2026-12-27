import {
  INDEXNOW_KEY,
  PRIMARY_DOMAIN,
  buildBingSiteAuthXml,
  buildIndexNowKeyFile,
  buildOpenSearchXml,
  buildPlatformAboutHtml,
  buildPlatformHelpHtml,
  buildPlatformPrivacyHtml,
  buildPlatformSitemapIndexXml,
  buildPlatformTermsHtml,
  buildRobotsTxt,
  classifyHost,
  escapeHtml,
  escapeXml,
  extractTenantSubdomain,
  parseStorefrontRoute,
  resolveTenantCanonicalOrigin,
  sanitizeSlug,
  toAbsoluteUrl,
  type SeoStorefrontPayload,
} from "./seo";
import {
  buildComparisonNotFoundHtml,
  buildComparisonPageHtml, comparisonSearchImageUrls, isJijiListing,
} from "./comparison-page";

interface Env {
  ASSETS: Fetcher;
  API: Fetcher;
}

function getClientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    ""
  );
}

function buildTenantHeaders(host: string, explicitSlug?: string | null): Record<string, string> {
  const headers: Record<string, string> = { "X-Forwarded-Host": host };
  const slug = explicitSlug || extractTenantSubdomain(host);
  if (slug) {
    headers["X-Tenant-Slug"] = slug;
  }
  return headers;
}

async function fetchCachedSeoJson<T>(
  api: Fetcher,
  apiPath: string,
  cacheKeySuffix: string,
  tenantHeaders: Record<string, string>,
  clientIp: string,
  ctx?: ExecutionContext,
  ttlSeconds = 60
): Promise<{ status: number; data: T | null }> {
  const cacheUrl = `https://seo-cache.internal${apiPath}?key=${encodeURIComponent(cacheKeySuffix)}`;
  const cacheRequest = new Request(cacheUrl, { method: "GET" });
  const cache =
    ttlSeconds > 0 && typeof caches !== "undefined"
      ? (caches as unknown as { default: Cache }).default
      : null;

  if (cache) {
    try {
      const cached = await cache.match(cacheRequest);
      if (cached) {
        if (cached.ok) {
          const json = (await cached.json()) as { success?: boolean; data?: T };
          if (json?.success === true && json.data !== null && json.data !== undefined) {
            return { status: cached.status, data: json.data };
          }
        }
        // Ignore previously cached errors or malformed envelopes.
      }
    } catch {
      // Cache lookup failed; fall through to live internal API request
    }
  }

  const headers = new Headers(tenantHeaders);
  if (clientIp) {
    headers.set("CF-Connecting-IP", clientIp);
  }

  try {
    const res = await api.fetch(new Request(`https://api.internal${apiPath}`, { method: "GET", headers }));
    if (!res.ok) {
      return { status: res.status, data: null };
    }

    const bodyText = await res.text();
    const parsed = JSON.parse(bodyText) as { success?: boolean; data?: T };
    if (parsed?.success !== true || parsed.data === null || parsed.data === undefined) {
      return { status: 502, data: null };
    }
    if (cache) {
      const cacheResponse = new Response(bodyText, {
        status: res.status,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": `public, max-age=${ttlSeconds}`,
        },
      });
      const save = cache.put(cacheRequest, cacheResponse).catch(() => {});
      if (ctx) ctx.waitUntil(save);
      else await save;
    }
    return { status: res.status, data: parsed.data };
  } catch {
    return { status: 502, data: null };
  }
}

function buildCspPolicy(isLocalHost = false): string {
  const localApiSources = isLocalHost ? " http://localhost:8787 http://127.0.0.1:8787" : "";
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://unpkg.com https://static.cloudflareinsights.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    `img-src 'self' data: blob: https:${localApiSources}`,
    `connect-src 'self' https://unpkg.com https://static.cloudflareinsights.com https://cloudflareinsights.com${localApiSources}`,
    "frame-src 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
}

function withSecurityHeaders(
  response: Response,
  options: { isLocalHost?: boolean; status?: number } = {}
): Response {
  const headers = new Headers(response.headers);
  headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(self), payment=(), usb=()"
  );
  headers.set("Content-Security-Policy", buildCspPolicy(Boolean(options.isLocalHost)));
  return new Response(response.body, {
    status: options.status ?? response.status,
    statusText: response.statusText,
    headers,
  });
}

function withRobotsHeader(response: Response, value: string, status?: number): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", value);
  return new Response(response.body, {
    status: status ?? response.status,
    statusText: response.statusText,
    headers,
  });
}

function parseTenantSettings(rawSettings: unknown): Record<string, unknown> {
  if (typeof rawSettings === "string") {
    try {
      const parsed = JSON.parse(rawSettings);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return rawSettings && typeof rawSettings === "object" ? (rawSettings as Record<string, unknown>) : {};
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const hostInfo = classifyHost(url.hostname);
    const clientIp = getClientIp(request);

    // Force HTTPS: any plain-HTTP request to a production host gets a 301 so only one (https) version is indexable.
    if (url.protocol === "http:" && !hostInfo.isLocalHost) {
      const secureUrl = new URL(request.url);
      secureUrl.protocol = "https:";
      secureUrl.port = "";
      if (request.method === "GET" || request.method === "HEAD") {
        return Response.redirect(secureUrl.toString(), 301);
      }
      return Response.redirect(secureUrl.toString(), 308);
    }

    // Consolidate www.store254.co.ke -> store254.co.ke and /index.html -> / via 301 canonical redirects.
    if (request.method === "GET" || request.method === "HEAD") {
      if (hostInfo.hostname === `www.${PRIMARY_DOMAIN}`) {
        const cleanPath = url.pathname === "/index.html" ? "/" : url.pathname;
        return Response.redirect(`https://${PRIMARY_DOMAIN}${cleanPath}${url.search}`, 301);
      }
      if (url.pathname === "/index.html") {
        return Response.redirect(`${url.origin}/${url.search}`, 301);
      }
    }

    // Keep the canonical public URL for MCP OAuth discovery, consent and token audience checks.
    const mcpOAuthPath = url.pathname === "/api/platform/mcp"
      || url.pathname === "/api/platform/publisher-mcp"
      || url.pathname.startsWith("/api/platform/agent-oauth/")
      || url.pathname === "/.well-known/oauth-authorization-server"
      || url.pathname === "/.well-known/oauth-protected-resource"
      || url.pathname === "/.well-known/oauth-protected-resource/api/platform/mcp"
      || url.pathname === "/.well-known/oauth-protected-resource/api/platform/publisher-mcp";
    if (mcpOAuthPath) {
      if (url.origin !== `https://${PRIMARY_DOMAIN}`) return new Response(null, { status: 404 });
      return env.API.fetch(request);
    }

    // Proxy API and OAuth endpoints directly to the backend worker.
    if (
      url.pathname === "/api" ||
      url.pathname.startsWith("/api/") ||
      url.pathname === "/auth" ||
      url.pathname.startsWith("/auth/")
    ) {
      // Shared cache for the public storefront's exact paged catalogue requests.
      // No auth/session calls, arbitrary queries, errors or private response headers are cached.
      const catalogPage = url.searchParams.get("page");
      const catalogRead = request.method === "GET" && hostInfo.isPlatformRoot &&
        !hostInfo.isPreviewHost && url.pathname === "/api/platform/comparisons" &&
        catalogPage !== null && /^[1-9]\d{0,4}$/.test(catalogPage) &&
        url.searchParams.get("limit") === "50" && url.searchParams.get("licensedPhotos") === "1" &&
        [...url.searchParams.keys()].length === 3 &&
        !request.headers.has("Authorization") && !request.headers.has("Cookie") &&
        (!request.headers.has("Origin") || request.headers.get("Origin") === url.origin);
      const catalogCache = catalogRead && typeof caches !== "undefined" ? (caches as unknown as {default?:Cache}).default : undefined;
      const catalogCacheKey = catalogCache ? new Request(`https://seo-cache.internal/public-comparison-catalog-v1?page=${catalogPage}`) : undefined;
      if (catalogCache && catalogCacheKey) {
        try { const hit = await catalogCache.match(catalogCacheKey); if(hit?.ok) return withRobotsHeader(hit,"noindex, nofollow"); } catch { /* use live API */ }
      }
      const isPublicMediaRead =
        url.pathname.startsWith("/api/media/") &&
        (request.method === "GET" || request.method === "HEAD");
      const edgeCache = isPublicMediaRead
        ? (caches as unknown as { default?: Cache }).default
        : undefined;
      const cacheKey = isPublicMediaRead
        ? new Request(`https://media-cache.internal/v2${url.pathname}`, { method: "GET" })
        : undefined;

      if (edgeCache && cacheKey) {
        const cached = await edgeCache.match(cacheKey);
        if (cached && cached.status === 200 && cached.headers.get("content-length") !== "0") {
          const ifNoneMatch = request.headers.get("if-none-match");
          const cachedEtag = cached.headers.get("etag");
          if (ifNoneMatch && cachedEtag && ifNoneMatch === cachedEtag) {
            return new Response(null, { status: 304, headers: new Headers(cached.headers) });
          }
          return new Response(request.method === "HEAD" ? null : cached.body, {
            status: cached.status,
            statusText: cached.statusText,
            headers: new Headers(cached.headers),
          });
        }
      }

      const apiUrl = new URL(`${url.pathname}${url.search}`, "https://api.internal");
      const headers = new Headers(request.headers);
      headers.set("X-Forwarded-Host", url.host);
      const sub = extractTenantSubdomain(url.host);
      if (sub && !headers.has("X-Tenant-Slug")) {
        headers.set("X-Tenant-Slug", sub);
      }
      headers.delete("X-CF-Latitude");
      headers.delete("X-CF-Longitude");
      headers.delete("X-CF-City");
      headers.delete("X-CF-Country");
      const cfMeta = (request as Request & {
        cf?: { latitude?: string | number; longitude?: string | number; city?: string; country?: string };
      }).cf;
      if (cfMeta?.latitude !== undefined && cfMeta?.longitude !== undefined) {
        headers.set("X-CF-Latitude", String(cfMeta.latitude));
        headers.set("X-CF-Longitude", String(cfMeta.longitude));
      }
      if (cfMeta?.city) headers.set("X-CF-City", String(cfMeta.city));
      if (cfMeta?.country) headers.set("X-CF-Country", String(cfMeta.country));

      const apiResponse = await env.API.fetch(
        new Request(apiUrl, {
          method: request.method,
          headers,
          body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
          redirect: "manual",
        })
      );

      if (catalogCache && catalogCacheKey && apiResponse.ok &&
          (apiResponse.headers.get("Content-Type") || "").includes("application/json") &&
          !apiResponse.headers.has("Set-Cookie")) {
        const save = (async()=>{
          const body = await apiResponse.clone().text();
          const data = JSON.parse(body);
          if(data?.success!==true || !Array.isArray(data.data) || data.pagination?.page!==Number(catalogPage)) return;
          const response = new Response(body,{headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=90","X-Content-Type-Options":"nosniff"}});
          await catalogCache.put(catalogCacheKey,response);
        })().catch(()=>{});
        if(ctx)ctx.waitUntil(save);else await save;
      }
      if (url.pathname.startsWith("/auth/") || url.pathname.startsWith("/api/platform/comparisons/icecat-image/")) {
        return apiResponse;
      }
      // Allow Googlebot-Image on public product photos (/api/media/*) & cache immutable responses at edge.
      if (url.pathname.startsWith("/api/media/")) {
        if (request.method === "GET" && apiResponse.status === 200 && edgeCache && cacheKey) {
          ctx?.waitUntil(edgeCache.put(cacheKey, apiResponse.clone()));
        }
        return apiResponse;
      }
      return withRobotsHeader(apiResponse, "noindex, nofollow");
    }

    // Dynamic robots.txt for both the root marketplace and every independent storefront subdomain.
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/robots.txt") {
      if (hostInfo.isPreviewHost || hostInfo.hostname === `api.${PRIMARY_DOMAIN}`) {
        return withSecurityHeaders(
          new Response(buildRobotsTxt({ isPreview: true, canonicalOrigin: url.origin }), {
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": "public, max-age=300",
            },
          }),
          { isLocalHost: hostInfo.isLocalHost }
        );
      }

      if (hostInfo.isPlatformRoot) {
        const robots = buildRobotsTxt({ isPreview: false, canonicalOrigin: "https://" + PRIMARY_DOMAIN, stores: [], includePlatformIndex: true })
          .replace("Allow: /api/media/", "Allow: /api/media/\nAllow: /api/platform/comparisons/\nAllow: /api/platform/comparisons\nDisallow: /api/platform/comparisons/icecat-image/");
        return withSecurityHeaders(new Response(robots, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" } }),{isLocalHost:hostInfo.isLocalHost});
      }
      return withSecurityHeaders(new Response("User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n",{headers:{"Content-Type":"text/plain; charset=utf-8"}}),{isLocalHost:hostInfo.isLocalHost});
    }

    // Dynamic XML sitemaps for root marketplace and independent subdomains.
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/sitemap-index.xml") {
      if (!hostInfo.isPlatformRoot || hostInfo.isPreviewHost) {
        return withSecurityHeaders(new Response("Not Found", { status: 404 }), {
          isLocalHost: hostInfo.isLocalHost,
        });
      }
      return withSecurityHeaders(
        new Response(buildPlatformSitemapIndexXml([]), {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
          },
        }),
        { isLocalHost: hostInfo.isLocalHost }
      );
    }

    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/sitemap.xml") {
      if (hostInfo.isPreviewHost || hostInfo.hostname === `api.${PRIMARY_DOMAIN}`) {
        return withSecurityHeaders(new Response("Not Found", { status: 404 }), {
          isLocalHost: hostInfo.isLocalHost,
        });
      }

      if (hostInfo.isPlatformRoot) {
        const { data: products } = await fetchCachedSeoJson<Array<{ slug: string; updatedAt?: string | number; imageUrl?: string | null; imageUrls?: string[] | string | null }>>(
          env.API,
          "/api/platform/comparisons/sitemap",
          "comparison-sitemap-v2",
          { "X-Forwarded-Host": url.host },
          clientIp,
          ctx,
          120
        );
        // A transient backend/database failure is not an empty catalogue.
        // Give crawlers a retryable error instead of publishing/caching a 200
        // containing only five static URLs and losing product discovery.
        const indexableProducts = Array.isArray(products)
          ? products.filter(product => product && typeof product.slug === "string" && /^[a-z0-9-]+$/i.test(product.slug))
          : null;
        if (!indexableProducts || (products!.length > 0 && indexableProducts.length === 0)) {
          return withSecurityHeaders(new Response(request.method === "HEAD" ? null : "Sitemap temporarily unavailable.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "60" },
          }), { isLocalHost: hostInfo.isLocalHost });
        }
        const baseSitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' + ["/", "/about", "/help", "/terms", "/privacy"].map(path => '<url><loc>https://' + PRIMARY_DOMAIN + path + '</loc></url>').join("\n") + "\n</urlset>";
        const productUrls = indexableProducts.map((product) => {
          const updated = product.updatedAt ? new Date(product.updatedAt) : null;
          // Only index photos served by Store254's public media route: these
          // are approved, first-party hosted product images. Icecat and
          // external source domains must retain their independent crawl policy.
          const photos = comparisonSearchImageUrls(product).filter(src => {
            const photo = new URL(src);
            return photo.origin === `https://${PRIMARY_DOMAIN}` && photo.pathname.startsWith("/api/media/");
          });
          return [
            "  <url>",
            `    <loc>https://${PRIMARY_DOMAIN}/compare/${escapeXml(product.slug)}</loc>`,
            ...(updated && Number.isFinite(updated.getTime()) ? [`    <lastmod>${updated.toISOString().slice(0, 10)}</lastmod>`] : []),
            "    <changefreq>weekly</changefreq>",
            "    <priority>0.8</priority>",
            ...[...new Set(photos)].map(src => `    <image:image><image:loc>${escapeXml(src)}</image:loc></image:image>`),
            "  </url>",
          ].join("\n");
        }).join("\n");
        const sitemap = productUrls ? baseSitemap.replace("</urlset>", `${productUrls}\n</urlset>`) : baseSitemap;
        return withSecurityHeaders(
          new Response(request.method === "HEAD" ? null : sitemap, {
            headers: {
              "Content-Type": "application/xml; charset=utf-8",
              "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
            },
          }),
          { isLocalHost: hostInfo.isLocalHost }
        );
      }

      return withSecurityHeaders(new Response("Legacy storefront sitemap retired.", { status: 410, headers: {"Cache-Control":"no-store"} }),{isLocalHost:hostInfo.isLocalHost});
    }

    // Bing Webmaster Tools ownership verification (store254.co.ke & *.store254.co.ke).
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/BingSiteAuth.xml") {
      const isOwnedDomain =
        !hostInfo.isPreviewHost &&
        hostInfo.hostname !== `api.${PRIMARY_DOMAIN}` &&
        (hostInfo.hostname === PRIMARY_DOMAIN ||
          hostInfo.hostname.endsWith(`.${PRIMARY_DOMAIN}`) ||
          hostInfo.isLocalHost);
      if (!isOwnedDomain) {
        return withSecurityHeaders(withRobotsHeader(new Response("Not Found", { status: 404 }), "noindex, nofollow"), {
          isLocalHost: hostInfo.isLocalHost,
        });
      }
      return withSecurityHeaders(
        new Response(request.method === "HEAD" ? null : buildBingSiteAuthXml(), {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          },
        }),
        { isLocalHost: hostInfo.isLocalHost }
      );
    }

    // IndexNow ownership key file (served on every platform and storefront host).
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      url.pathname === `/${INDEXNOW_KEY}.txt` &&
      !hostInfo.isPreviewHost &&
      hostInfo.hostname !== `api.${PRIMARY_DOMAIN}`
    ) {
      return withSecurityHeaders(
        new Response(request.method === "HEAD" ? null : buildIndexNowKeyFile(), {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=86400",
            "X-Robots-Tag": "noindex",
          },
        }),
        { isLocalHost: hostInfo.isLocalHost }
      );
    }

    // OpenSearch descriptor for Firefox, Edge, Chrome, and search engine discovery.
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/opensearch.xml") {
      if (hostInfo.isPreviewHost || hostInfo.hostname === `api.${PRIMARY_DOMAIN}`) {
        return withSecurityHeaders(withRobotsHeader(new Response("Not Found", { status: 404 }), "noindex, nofollow"), {
          isLocalHost: hostInfo.isLocalHost,
        });
      }

      const explicitSlug = sanitizeSlug(url.searchParams.get("store") || url.searchParams.get("subdomain"));
      if (hostInfo.isPlatformRoot && !explicitSlug) {
        const origin = hostInfo.isLocalHost ? url.origin : `https://${PRIMARY_DOMAIN}`;
        const xml = buildOpenSearchXml({
          origin,
          shortName: "Store254",
          description: "Compare product prices from Kenyan sellers on Store254.",
          iconUrl: `${origin}/assets/pwa-icon-192.png`,
        });
        return withSecurityHeaders(
          new Response(request.method === "HEAD" ? null : xml, {
            headers: {
              "Content-Type": "application/opensearchdescription+xml; charset=utf-8",
              "Cache-Control": "public, max-age=3600",
            },
          }),
          { isLocalHost: hostInfo.isLocalHost }
        );
      }

      const tenantHeaders = buildTenantHeaders(url.host, explicitSlug);
      const { data: storefrontPayload } = await fetchCachedSeoJson<SeoStorefrontPayload>(
        env.API,
        "/api/seo/storefront",
        explicitSlug || hostInfo.hostname,
        tenantHeaders,
        clientIp,
        ctx,
        120
      );
      if (!storefrontPayload?.tenant) {
        return withSecurityHeaders(new Response("Not Found", { status: 404 }), {
          isLocalHost: hostInfo.isLocalHost,
        });
      }
      const canonicalOrigin = resolveTenantCanonicalOrigin(url, storefrontPayload.tenant);
      const tenantSettings = parseTenantSettings(storefrontPayload.tenant.settings);
      const iconUrl =
        toAbsoluteUrl(tenantSettings.logoUrl, canonicalOrigin) || `${canonicalOrigin}/assets/pwa-icon-192.png`;
      const xml = buildOpenSearchXml({
        origin: canonicalOrigin,
        shortName: storefrontPayload.tenant.name,
        description: `Search products and services from ${storefrontPayload.tenant.name} on Store254.`,
        iconUrl,
      });
      return withSecurityHeaders(
        new Response(request.method === "HEAD" ? null : xml, {
          headers: {
            "Content-Type": "application/opensearchdescription+xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        }),
        { isLocalHost: hostInfo.isLocalHost }
      );
    }

    // Serve /favicon.ico cleanly for Firefox, Safari, Bing, DuckDuckGo, and Yandex crawlers.
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/favicon.ico") {
      const icoAsset = await env.ASSETS.fetch(new Request(new URL("/favicon.ico", url.origin), { method: request.method }));
      const headers = new Headers(icoAsset.headers);
      headers.set("Content-Type", "image/x-icon");
      headers.set("Cache-Control", "public, max-age=604800, stale-while-revalidate=86400");
      return withSecurityHeaders(
        new Response(request.method === "HEAD" ? null : icoAsset.body, {
          status: icoAsset.status,
          headers,
        }),
        { isLocalHost: hostInfo.isLocalHost }
      );
    }

    const route = parseStorefrontRoute(url.pathname);
    const explicitStoreSlug = sanitizeSlug(url.searchParams.get("store") || url.searchParams.get("subdomain"));
    const isTenantContext = !hostInfo.isPlatformRoot || Boolean(explicitStoreSlug);


    // Product-first marketplace. The old seller storefront shell remains isolated from public discovery.
    if ((request.method === "GET" || request.method === "HEAD") && !isTenantContext &&
        (url.pathname === "/" || url.pathname === "/price-marketplace.html")) {
      if (url.pathname !== "/") return Response.redirect(new URL("/", url.origin).toString(), 302);
      const newHome = await env.ASSETS.fetch(new Request(new URL("/", url.origin), { headers: request.headers }));
      if (!newHome.ok) return withSecurityHeaders(new Response("Marketplace temporarily unavailable.", { status: 503 }), { isLocalHost: hostInfo.isLocalHost });
      let home = await newHome.text();
      try {
        const { data } = await fetchCachedSeoJson<Array<{ title: string; slug: string; imageUrl?: string | null; offers?: Array<{ price: number; productUrl?: string; matchStatus?: string; priceRefreshStatus?: string }> }>>(
          env.API, "/api/platform/comparisons?page=1&limit=50", "price-marketplace-links", { "X-Forwarded-Host": url.host }, clientIp, ctx, 60
        );
        const links = (data || []).filter(product => /^[a-z0-9-]+$/i.test(product.slug || "")).slice(0,24).map(product => {
          const prices = (product.offers || []).filter(offer => offer.priceRefreshStatus !== "OUT_OF_STOCK" && offer.matchStatus !== "UNVERIFIED_JIJI" && !isJijiListing(offer.productUrl)).map(offer => Number(offer.price)).filter(price => price > 0 && Number.isFinite(price));
          const price = prices.length ? "From KES " + Math.min(...prices).toLocaleString("en-KE") : (product.offers || []).some(offer => offer.matchStatus === "UNVERIFIED_JIJI" || isJijiListing(offer.productUrl)) ? "Unverified Jiji listings available" : "Compare offers";
          const image = toAbsoluteUrl(product.imageUrl, url.origin);
          const knownPhoto = Boolean(image && image !== url.origin + "/");
          const photoState = knownPhoto ? "loading" : "checking";
          const photo = knownPhoto ? '<img src="' + escapeHtml(image) + '" alt="' + escapeHtml(product.title) + '" loading="lazy" decoding="async">' : "";
          const status = '<span class="product-photo-status"><span class="product-photo-icon" aria-hidden="true"></span><span class="product-photo-label">Loading photo…</span></span>';
          return '<article class="product-card"><a class="product-media" data-initial-photo data-photo-state="' + photoState + '" aria-label="View ' + escapeHtml(product.title) + '" href="/compare/' + escapeHtml(product.slug) + '">' + photo + status + '</a><div class="product-body"><h3><a href="/compare/' + escapeHtml(product.slug) + '">' + escapeHtml(product.title) + '</a></h3><p class="product-price">' + escapeHtml(price) + '</p><a class="button secondary" href="/compare/' + escapeHtml(product.slug) + '">Compare sellers</a></div></article>';
        });
        home = home.replace("<!-- CATALOG_LINKS -->", links.join(""));
      } catch { /* the browser can still fetch its catalog independently */ }
      const headers = new Headers(newHome.headers);
      headers.set("Cache-Control", "no-cache"); headers.delete("Content-Length"); headers.delete("ETag"); headers.delete("Content-Encoding");
      return withSecurityHeaders(withRobotsHeader(new Response(request.method === "HEAD" ? null : home,{headers}),hostInfo.isPreviewHost?"noindex, nofollow":"index, follow"),{isLocalHost:hostInfo.isLocalHost});
    }
    if ((request.method === "GET" || request.method === "HEAD") && !isTenantContext &&
        (/^\/stores\/?$/.test(url.pathname) || /^\/directory(?:\/|$)/.test(url.pathname))) {
      const target = new URL("/#catalog", url.origin);
      return withSecurityHeaders(new Response(null,{status:302,headers:{Location:target.toString(),"Cache-Control":"no-store"}}),{isLocalHost:hostInfo.isLocalHost});
    }
    if ((request.method === "GET" || request.method === "HEAD") && isTenantContext &&
        (route.kind === "home" || route.kind === "item" || route.kind === "category")) {
      return withSecurityHeaders(withRobotsHeader(new Response(request.method === "HEAD" ? null : "This legacy storefront has retired. Browse product offers on Store254 at https://store254.co.ke/.", {status:410,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}}),"noindex, follow"),{isLocalHost:hostInfo.isLocalHost});
    }

    const comparisonPageMatch = !isTenantContext && url.pathname.match(/^\/compare\/([a-z0-9-]+)\/?$/i);
    if ((request.method === "GET" || request.method === "HEAD") && comparisonPageMatch) {
      const slug = decodeURIComponent(comparisonPageMatch[1]);
      const { status, data: product } = await fetchCachedSeoJson<any>(
        env.API,
        `/api/platform/comparisons/slug/${encodeURIComponent(slug)}`,
        `comparison:${slug}`,
        { "X-Forwarded-Host": url.host },
        clientIp,
        ctx,
        60
      );
      if (!product) {
        const notFound = status === 404 ? 404 : 503;
        const html = buildComparisonNotFoundHtml(notFound !== 404);
        return withSecurityHeaders(new Response(request.method === "HEAD" ? null : html, {
          status: notFound,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            ...(notFound === 503 ? { "Retry-After": "30" } : {}),
            "X-Robots-Tag": "noindex, nofollow",
          },
        }), { isLocalHost: hostInfo.isLocalHost });
      }
      const page = buildComparisonPageHtml(product, slug);
      return withSecurityHeaders(new Response(request.method === "HEAD" ? null : page, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
          ...(hostInfo.isPreviewHost ? { "X-Robots-Tag": "noindex, nofollow" } : {}),
        },
      }), { isLocalHost: hostInfo.isLocalHost });
    }

    // Service worker and offline fallback bypass SEO HTMLRewriter transformations.
    // Tenant subdomains never install an offline PWA shell; if one was previously registered,
    // immediately clear its caches, unregister it, and reload any open tabs cleanly.
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/sw.js") {
      if (!hostInfo.isPlatformRoot) {
        const cleanupSw = [
          'self.addEventListener("install", () => self.skipWaiting());',
          'self.addEventListener("activate", (event) => {',
          "  event.waitUntil(",
          "    caches.keys()",
          "      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))",
          "      .then(() => self.registration.unregister())",
          '      .then(() => self.clients.matchAll({ type: "window" }))',
          "      .then((clients) => Promise.all(clients.map((client) => client.navigate(client.url))))",
          "  );",
          "});",
        ].join("\n");
        return withSecurityHeaders(
          new Response(request.method === "HEAD" ? null : cleanupSw, {
            status: 200,
            headers: {
              "Content-Type": "application/javascript; charset=utf-8",
              "Cache-Control": "no-cache, no-store, must-revalidate",
              "Service-Worker-Allowed": "/",
            },
          }),
          { isLocalHost: hostInfo.isLocalHost }
        );
      }
      const swAsset = await env.ASSETS.fetch(request);
      const headers = new Headers(swAsset.headers);
      headers.set("Content-Type", "application/javascript; charset=utf-8");
      headers.set("Cache-Control", "no-cache, no-store, must-revalidate");
      headers.set("Service-Worker-Allowed", "/");
      return withSecurityHeaders(
        new Response(request.method === "HEAD" ? null : swAsset.body, {
          status: swAsset.status,
          headers,
        }),
        { isLocalHost: hostInfo.isLocalHost }
      );
    }

    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/offline.html") {
      const offlineRes = await env.ASSETS.fetch(request);
      return withSecurityHeaders(withRobotsHeader(offlineRes, "noindex, nofollow"), {
        isLocalHost: hostInfo.isLocalHost,
      });
    }

    // Web App Manifest: always install the main Store254 platform app (never subdomain-scoped PWAs).
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/manifest.webmanifest") {
      if (isTenantContext) {
        const rootOrigin = `https://${PRIMARY_DOMAIN}`;
        const manifestBody = JSON.stringify({
          id: `${rootOrigin}/`,
          name: "Store254 — Kenya Online Stores & Marketplace",
          short_name: "Store254",
          description: "Compare Kenyan seller offers, then contact the seller directly.",
          start_url: `${rootOrigin}/`,
          scope: `${rootOrigin}/`,
          display: "standalone",
          orientation: "portrait-primary",
          background_color: "#ffffff",
          theme_color: "#0f7a44",
          lang: "en-KE",
          icons: [
            { src: `${rootOrigin}/assets/pwa-icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
            { src: `${rootOrigin}/assets/pwa-icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
            { src: `${rootOrigin}/assets/pwa-icon-maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        }, null, 2);
        return withSecurityHeaders(
          new Response(request.method === "HEAD" ? null : manifestBody, {
            headers: {
              "Content-Type": "application/manifest+json; charset=utf-8",
              "Cache-Control": "public, max-age=300",
            },
          }),
          { isLocalHost: hostInfo.isLocalHost }
        );
      }

      const staticManifest = await env.ASSETS.fetch(request);
      const headers = new Headers(staticManifest.headers);
      headers.set("Content-Type", "application/manifest+json; charset=utf-8");
      headers.set("Cache-Control", "public, max-age=300");
      return withSecurityHeaders(
        new Response(request.method === "HEAD" ? null : staticManifest.body, {
          status: staticManifest.status,
          headers,
        }),
        { isLocalHost: hostInfo.isLocalHost }
      );
    }

    // Public support pages share the canonical marketplace navigation and metadata.
    if ((request.method === "GET" || request.method === "HEAD") &&
        /^\/(?:about|why-us|help|faq|terms|privacy)\/?$/.test(url.pathname)) {
      const path = url.pathname.replace(/\/$/, "");
      const targetPath = path === "/why-us" ? "/about" : path === "/faq" ? "/help" : path;
      if (isTenantContext && !hostInfo.isPreviewHost) return Response.redirect(`https://${PRIMARY_DOMAIN}${targetPath}`, 302);
      if (path !== targetPath || url.pathname !== path) return Response.redirect(new URL(targetPath, url.origin).toString(), 301);
      const page = targetPath === "/about" ? buildPlatformAboutHtml(hostInfo.isPreviewHost) :
        targetPath === "/help" ? buildPlatformHelpHtml(hostInfo.isPreviewHost) :
        targetPath === "/privacy" ? buildPlatformPrivacyHtml(hostInfo.isPreviewHost) :
        buildPlatformTermsHtml(hostInfo.isPreviewHost);
      return withSecurityHeaders(new Response(request.method === "HEAD" ? null : page.html, {
        status: page.status,
        headers: {"Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": page.robots, "Cache-Control": "public, max-age=300, stale-while-revalidate=600"},
      }), { isLocalHost: hostInfo.isLocalHost });
    }

    // Admin routes get explicit noindex headers
    if (route.kind === "admin") {
      let adminRequest = request;
      const isStoreAdminPath =
        url.pathname === "/admin" || url.pathname === "/admin/" || url.pathname === "/admin.html";
      if (isTenantContext && isStoreAdminPath && request.method === "GET") {
        try {
          const tenantHeaders = buildTenantHeaders(url.host, explicitStoreSlug);
          const cacheScope = explicitStoreSlug || hostInfo.hostname;
          const { data: adminStorePayload } = await fetchCachedSeoJson<SeoStorefrontPayload>(
            env.API,
            "/api/seo/storefront",
            cacheScope,
            tenantHeaders,
            clientIp,
            ctx,
            hostInfo.isLocalHost ? 0 : 60
          );
          if (adminStorePayload?.tenant) {
            const adminTenantSettings = parseTenantSettings(adminStorePayload.tenant.settings);
            const adminIsRentals =
              adminStorePayload.tenant.businessType === "RENTALS" ||
              adminTenantSettings.templateId === "rentals";
            const adminIsRealEstate =
              !adminIsRentals &&
              (adminStorePayload.tenant.businessType === "REAL_ESTATE" ||
                adminTenantSettings.templateId === "real-estate");
            if (adminIsRentals) {
              adminRequest = new Request(new URL("/templates/rentals/admin.html", url.origin), {
                method: "GET",
                headers: request.headers,
              });
            } else if (adminIsRealEstate) {
              adminRequest = new Request(new URL("/templates/real-estate/admin.html", url.origin), {
                method: "GET",
                headers: request.headers,
              });
            }
          }
        } catch {
          // Fall back to default admin shell only if tenant lookup fails
        }
      }
      const adminRes = await env.ASSETS.fetch(adminRequest);
      return withSecurityHeaders(withRobotsHeader(adminRes, "noindex, nofollow"), {
        isLocalHost: hostInfo.isLocalHost,
      });
    }

    // Direct URLs to obsolete public shop templates are retired, including extensionless asset redirects.
    if (/^\/templates\/[^/]+(?:\/(?:index|storefront)(?:\.html)?)?\/?$/i.test(url.pathname)) {
      return withSecurityHeaders(new Response("Legacy storefront retired.", {status:410,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex"}}),{isLocalHost:hostInfo.isLocalHost});
    }

    // Only static public assets remain outside the explicit product-first routes above.
    const assetResponse = await env.ASSETS.fetch(request);
    const headers = new Headers(assetResponse.headers);
    if (assetResponse.ok && (url.pathname.startsWith("/assets/") || ((url.pathname.startsWith("/styles/") || url.pathname.startsWith("/scripts/")) && url.searchParams.has("v")))) {
      headers.set("Cache-Control", "public, max-age=604800, stale-while-revalidate=86400");
    }
    const isHtml = (headers.get("content-type") || "").includes("text/html");
    // Preserve authenticated/admin assets, legal documents and the offline page, but never expose old store templates as public shopping entry points.
    if (isHtml && /^\/templates\/[^/]+\/(?:index|storefront)\.html$/i.test(url.pathname)) {
      return withSecurityHeaders(new Response("Legacy storefront retired.", {status:410,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex"}}),{isLocalHost:hostInfo.isLocalHost});
    }
    const out = new Response(request.method === "HEAD" ? null : assetResponse.body,{status:assetResponse.status,statusText:assetResponse.statusText,headers});
    return withSecurityHeaders(hostInfo.isPreviewHost ? withRobotsHeader(out,"noindex, nofollow") : out,{isLocalHost:hostInfo.isLocalHost});
  },
};
