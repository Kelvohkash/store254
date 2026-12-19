import {
  INDEXNOW_KEY,
  PRIMARY_DOMAIN,
  buildBingSiteAuthXml,
  buildIndexNowKeyFile,
  buildOpenSearchXml,
  buildPlatformAboutHtml,
  buildPlatformDirectoryHtml,
  buildPlatformPrivacyHtml,
  buildPlatformSeoData,
  buildPlatformSitemapIndexXml,
  buildPlatformSitemapXml,
  buildPlatformTermsHtml,
  buildRobotsTxt,
  buildStorefrontSeoData,
  buildStorefrontSitemapXml,
  classifyHost,
  escapeHtml,
  extractTenantSubdomain,
  getDirectoryHubForBusinessType,
  parseStorefrontRoute,
  resolveTenantCanonicalOrigin,
  sanitizeCssUrl,
  sanitizeSlug,
  toAbsoluteUrl,
  type PlatformStoreSeo,
  type SeoItemDetailPayload,
  type SeoStorefrontPayload,
} from "./seo";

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
  const cache = typeof caches !== "undefined" ? (caches as unknown as { default: Cache }).default : null;

  if (cache) {
    try {
      const cached = await cache.match(cacheRequest);
      if (cached) {
        if (!cached.ok) {
          return { status: cached.status, data: null };
        }
        const json = (await cached.json()) as { success?: boolean; data?: T };
        return { status: cached.status, data: json?.success ? (json.data ?? null) : null };
      }
    } catch {
      // Cache lookup failed; fall through to live internal API request
    }
  }

  const headers = new Headers(tenantHeaders);
  if (clientIp) {
    headers.set("CF-Connecting-IP", clientIp);
  }

  const res = await api.fetch(new Request(`https://api.internal${apiPath}`, { method: "GET", headers }));
  if (!res.ok) {
    return { status: res.status, data: null };
  }

  const bodyText = await res.text();
  if (cache) {
    const cacheResponse = new Response(bodyText, {
      status: res.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": `public, max-age=${ttlSeconds}`,
      },
    });
    if (ctx) {
      ctx.waitUntil(cache.put(cacheRequest, cacheResponse));
    } else {
      await cache.put(cacheRequest, cacheResponse);
    }
  }

  try {
    const parsed = JSON.parse(bodyText) as { success?: boolean; data?: T };
    return { status: res.status, data: parsed?.success ? (parsed.data ?? null) : null };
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

function removeHiddenClass(el: Element): void {
  const cls = el.getAttribute("class") || "";
  if (!cls) return;
  const next = cls
    .split(/\s+/)
    .filter((token) => token && token !== "hidden")
    .join(" ");
  if (next) {
    el.setAttribute("class", next);
  } else {
    el.removeAttribute("class");
  }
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

    // Proxy API and OAuth endpoints directly to the backend worker.
    if (
      url.pathname === "/api" ||
      url.pathname.startsWith("/api/") ||
      url.pathname === "/auth" ||
      url.pathname.startsWith("/auth/")
    ) {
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

      if (url.pathname.startsWith("/auth/")) {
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
        const { data: stores } = await fetchCachedSeoJson<PlatformStoreSeo[]>(
          env.API,
          "/api/platform/seo-stores",
          "platform-stores",
          { "X-Forwarded-Host": url.host },
          clientIp,
          ctx,
          120
        );
        return withSecurityHeaders(
          new Response(
            buildRobotsTxt({
              isPreview: false,
              canonicalOrigin: `https://${PRIMARY_DOMAIN}`,
              stores: stores || [],
              includePlatformIndex: true,
            }),
            {
              headers: {
                "Content-Type": "text/plain; charset=utf-8",
                "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
              },
            }
          ),
          { isLocalHost: hostInfo.isLocalHost }
        );
      }

      const tenantHeaders = buildTenantHeaders(url.host);
      const { status, data: storefrontPayload } = await fetchCachedSeoJson<SeoStorefrontPayload>(
        env.API,
        "/api/seo/storefront",
        hostInfo.hostname,
        tenantHeaders,
        clientIp,
        ctx,
        120
      );

      if (!storefrontPayload?.tenant) {
        if (status !== 404 && status !== 200) {
          return withSecurityHeaders(
            new Response("User-agent: *\nDisallow:\n", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "30" },
            }),
            { isLocalHost: hostInfo.isLocalHost }
          );
        }
        return withSecurityHeaders(
          new Response("User-agent: *\nDisallow: /\n", {
            status: 404,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          }),
          { isLocalHost: hostInfo.isLocalHost }
        );
      }

      const canonicalOrigin = resolveTenantCanonicalOrigin(url, storefrontPayload.tenant);
      return withSecurityHeaders(
        new Response(
          buildRobotsTxt({
            isPreview: false,
            canonicalOrigin,
          }),
          {
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
            },
          }
        ),
        { isLocalHost: hostInfo.isLocalHost }
      );
    }

    // Dynamic XML sitemaps for root marketplace and independent subdomains.
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/sitemap-index.xml") {
      if (!hostInfo.isPlatformRoot || hostInfo.isPreviewHost) {
        return withSecurityHeaders(new Response("Not Found", { status: 404 }), {
          isLocalHost: hostInfo.isLocalHost,
        });
      }
      const { data: stores } = await fetchCachedSeoJson<PlatformStoreSeo[]>(
        env.API,
        "/api/platform/seo-stores",
        "platform-stores",
        { "X-Forwarded-Host": url.host },
        clientIp,
        ctx,
        120
      );
      return withSecurityHeaders(
        new Response(buildPlatformSitemapIndexXml(stores || []), {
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
        const { data: stores } = await fetchCachedSeoJson<PlatformStoreSeo[]>(
          env.API,
          "/api/platform/seo-stores",
          "platform-stores",
          { "X-Forwarded-Host": url.host },
          clientIp,
          ctx,
          120
        );
        const { data: products } = await fetchCachedSeoJson<Array<{ slug: string; updatedAt?: string | number }>>(
          env.API,
          "/api/platform/comparisons/sitemap",
          "comparison-sitemap",
          { "X-Forwarded-Host": url.host },
          clientIp,
          ctx,
          120
        );
        const baseSitemap = buildPlatformSitemapXml(stores || []);
        const productUrls = (products || []).map((product) => [
          "  <url>",
          `    <loc>https://${PRIMARY_DOMAIN}/compare/${escapeHtml(product.slug)}</loc>`,
          `    <lastmod>${new Date(product.updatedAt || Date.now()).toISOString().slice(0, 10)}</lastmod>`,
          "    <changefreq>weekly</changefreq>",
          "    <priority>0.8</priority>",
          "  </url>",
        ].join("\n")).join("\n");
        const sitemap = productUrls ? baseSitemap.replace("</urlset>", `${productUrls}\n</urlset>`) : baseSitemap;
        return withSecurityHeaders(
          new Response(sitemap, {
            headers: {
              "Content-Type": "application/xml; charset=utf-8",
              "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
            },
          }),
          { isLocalHost: hostInfo.isLocalHost }
        );
      }

      const tenantHeaders = buildTenantHeaders(url.host);
      const { status, data: storefrontPayload } = await fetchCachedSeoJson<SeoStorefrontPayload>(
        env.API,
        "/api/seo/storefront",
        hostInfo.hostname,
        tenantHeaders,
        clientIp,
        ctx,
        60
      );

      if (!storefrontPayload?.tenant) {
        return withSecurityHeaders(
          new Response("Storefront sitemap not found", {
            status: status === 404 ? 404 : 503,
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              ...(status === 404 ? { "X-Robots-Tag": "noindex, nofollow" } : { "Retry-After": "30" }),
            },
          }),
          { isLocalHost: hostInfo.isLocalHost }
        );
      }

      const canonicalOrigin = resolveTenantCanonicalOrigin(url, storefrontPayload.tenant);
      return withSecurityHeaders(
        new Response(buildStorefrontSitemapXml(canonicalOrigin, storefrontPayload), {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
          },
        }),
        { isLocalHost: hostInfo.isLocalHost }
      );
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
          description: "Search Kenyan online stores, products, and services on Store254.",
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
        return withSecurityHeaders(new Response(notFound === 404 ? "Product comparison not found." : "Product information is temporarily unavailable.", {
          status: notFound,
          headers: { "Content-Type": "text/plain; charset=utf-8", ...(notFound === 503 ? { "Retry-After": "30" } : { "X-Robots-Tag": "noindex, nofollow" }) },
        }), { isLocalHost: hostInfo.isLocalHost });
      }
      const title = escapeHtml(product.title || "Product price comparison");
      const description = escapeHtml(String(product.description || `Compare prices for ${product.title} from Kenyan shops and websites.`).slice(0, 300));
      const image = product.imageUrl ? `<meta property="og:image" content="${escapeHtml(product.imageUrl)}">` : "";
      const offers = Array.isArray(product.offers) ? product.offers : [];
      const offerHtml = offers.map((offer: any) => `<tr><th scope="row">${escapeHtml(offer.sellerName)}</th><td>KES ${Number(offer.price || 0).toLocaleString("en-KE")}</td><td>${escapeHtml(offer.address || (offer.offerType === "PHYSICAL" ? "Visit shop" : "Online"))}</td><td>${offer.productUrl ? `<a href="${escapeHtml(offer.productUrl)}" rel="nofollow sponsored">Visit seller</a>` : escapeHtml(offer.contactPhone || "Contact seller")}</td></tr>`).join("");
      const jsonLd = JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name: product.title, description: product.description, image: product.imageUrl || undefined, offers: offers.map((offer: any) => ({ "@type": "Offer", priceCurrency: "KES", price: offer.price, availability: "https://schema.org/InStock", url: offer.productUrl || undefined, seller: { "@type": "Organization", name: offer.sellerName } })) }).replace(/</g, "\\u003c");
      const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} price comparison | Store254</title><meta name="description" content="${description}"><link rel="canonical" href="https://${PRIMARY_DOMAIN}/compare/${escapeHtml(slug)}"><meta property="og:type" content="product"><meta property="og:title" content="${title} price comparison"><meta property="og:description" content="${description}">${image}<script type="application/ld+json">${jsonLd}</script><style>body{margin:0;background:#f5f8f5;color:#20352a;font:16px/1.6 system-ui,sans-serif}main{max-width:900px;margin:4rem auto;padding:1.5rem;background:white;border:1px solid #dfe9e1;border-radius:1rem}a{color:#087b4d}h1{line-height:1.2}img{display:block;max-width:100%;max-height:400px;object-fit:contain;margin:1rem 0}table{width:100%;border-collapse:collapse;margin-top:1.5rem}th,td{text-align:left;padding:.8rem;border-bottom:1px solid #e3ebe5}</style></head><body><main><a href="/">Store254</a><h1>${title}</h1><p>${description}</p>${image ? `<img src="${escapeHtml(product.imageUrl)}" alt="${title}">` : ""}${Number(product.marketPrice) > 0 ? `<p>Market price reference: <strong>KES ${Number(product.marketPrice).toLocaleString("en-KE")}</strong></p>` : ""}<h2>Compare shops and websites</h2><table><thead><tr><th>Seller</th><th>Price</th><th>Location</th><th>Buy</th></tr></thead><tbody>${offerHtml}</tbody></table></main></body></html>`;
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
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/sw.js") {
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
          description: "Browse independent Kenyan stores, products, and services across all 47 counties, or launch your own storefront.",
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

    // Legal Pages (/terms and /privacy): serve on root domain, redirect tenant subdomains to canonical root
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      (url.pathname === "/terms" ||
        url.pathname === "/terms/" ||
        url.pathname === "/privacy" ||
        url.pathname === "/privacy/")
    ) {
      const targetPath = url.pathname.startsWith("/privacy") ? "/privacy" : "/terms";
      if (isTenantContext) {
        return Response.redirect(`https://${PRIMARY_DOMAIN}${targetPath}`, 302);
      }
      const legalPage =
        targetPath === "/privacy"
          ? buildPlatformPrivacyHtml(hostInfo.isPreviewHost)
          : buildPlatformTermsHtml(hostInfo.isPreviewHost);
      return withSecurityHeaders(
        new Response(request.method === "HEAD" ? null : legalPage.html, {
          status: legalPage.status,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "X-Robots-Tag": legalPage.robots,
            "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
          },
        }),
        { isLocalHost: hostInfo.isLocalHost }
      );
    }

    // About Page (/about) on platform root domain (kept off top header nav; indexed via sitemap & subtle footer link)
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      !isTenantContext &&
      (url.pathname === "/about" || url.pathname === "/about/")
    ) {
      const aboutPage = buildPlatformAboutHtml(hostInfo.isPreviewHost);
      return withSecurityHeaders(
        new Response(request.method === "HEAD" ? null : aboutPage.html, {
          status: aboutPage.status,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "X-Robots-Tag": aboutPage.robots,
            "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
          },
        }),
        { isLocalHost: hostInfo.isLocalHost }
      );
    }

    // Marketplace Directory Hub Pages (/directory and /directory/:category) on root domain
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      !isTenantContext &&
      (url.pathname === "/directory" || url.pathname.startsWith("/directory/"))
    ) {
      const dirMatch = url.pathname.match(/^\/directory(?:\/([^/]+))?\/?$/);
      if (dirMatch) {
        const categorySlug = dirMatch[1] ? decodeURIComponent(dirMatch[1]) : "";
        const page = Number(url.searchParams.get("page") || "1");
        const { data: stores } = await fetchCachedSeoJson<PlatformStoreSeo[]>(
          env.API,
          "/api/platform/seo-stores",
          "platform-stores",
          { "X-Forwarded-Host": url.host },
          clientIp,
          ctx,
          120
        );
        const dirPage = buildPlatformDirectoryHtml(stores || [], {
          categorySlug,
          page,
          isPreview: hostInfo.isPreviewHost,
        });
        return withSecurityHeaders(
          new Response(request.method === "HEAD" ? null : dirPage.html, {
            status: dirPage.status,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "X-Robots-Tag": dirPage.robots,
              "Cache-Control": "public, max-age=120, stale-while-revalidate=600",
            },
          }),
          { isLocalHost: hostInfo.isLocalHost }
        );
      }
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
            60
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

    const isPlatformStoresPage = !isTenantContext && (url.pathname === "/stores" || url.pathname === "/stores/");

    // Serve base index.html for home, /stores, or storefront SPA deep paths (/category/:slug, /item/:slug)
    const shouldServeStorefrontShell =
      route.kind === "home" ||
      isPlatformStoresPage ||
      (isTenantContext && (route.kind === "category" || route.kind === "item"));

    const assetRequest =
      shouldServeStorefrontShell && (route.kind !== "home" || isPlatformStoresPage)
        ? new Request(new URL("/", url.origin), { method: request.method, headers: request.headers })
        : request;

    const assetResponse = await env.ASSETS.fetch(assetRequest);
    const contentType = assetResponse.headers.get("content-type") || "";

    if (
      request.method !== "GET" ||
      !shouldServeStorefrontShell ||
      !contentType.includes("text/html") ||
      typeof HTMLRewriter === "undefined"
    ) {
      let outResponse = assetResponse;
      const isCacheableStatic =
        (request.method === "GET" || request.method === "HEAD") &&
        assetResponse.ok &&
        (url.pathname.startsWith("/assets/") ||
          ((url.pathname.startsWith("/styles/") || url.pathname.startsWith("/scripts/")) && url.searchParams.has("v")));
      if (isCacheableStatic) {
        const headers = new Headers(assetResponse.headers);
        headers.set("Cache-Control", "public, max-age=604800, stale-while-revalidate=86400");
        outResponse = new Response(request.method === "HEAD" ? null : assetResponse.body, {
          status: assetResponse.status,
          statusText: assetResponse.statusText,
          headers,
        });
      }
      const wrapped = hostInfo.isPreviewHost ? withRobotsHeader(outResponse, "noindex, nofollow") : outResponse;
      return withSecurityHeaders(wrapped, { isLocalHost: hostInfo.isLocalHost });
    }

    // 1. Platform Marketplace Home & Stores Directory SSR & SEO (store254.co.ke, store254.co.ke/stores)
    if (!isTenantContext && (route.kind === "home" || isPlatformStoresPage)) {
      let stores: PlatformStoreSeo[] = [];
      try {
        const res = await fetchCachedSeoJson<PlatformStoreSeo[]>(
          env.API,
          "/api/platform/seo-stores",
          "platform-stores",
          { "X-Forwarded-Host": url.host },
          clientIp,
          ctx,
          120
        );
        if (Array.isArray(res.data)) {
          stores = res.data;
        }
      } catch {
        stores = [];
      }

      const seo = buildPlatformSeoData(stores, hostInfo.isPreviewHost, {
        view: isPlatformStoresPage ? "stores" : "home",
      });
      let rewriter = new HTMLRewriter()
        .on("title", {
          element(el) {
            el.setInnerContent(seo.title);
          },
        })
        .on('meta[name="description"]', {
          element(el) {
            el.setAttribute("content", seo.description);
          },
        })
        .on('link[rel="search"]', {
          element(el) {
            el.setAttribute("title", "Store254");
            el.setAttribute("href", `https://${PRIMARY_DOMAIN}/opensearch.xml`);
          },
        })
        .on("head", {
          element(el) {
            el.append(seo.headTagsHtml, { html: true });
          },
        })
        .on("#banner-store-name", {
          element(el) {
            el.tagName = "p";
          },
        })
        .on("#platform-stores-grid", {
          element(el) {
            if (seo.ssrStoresHtml) {
              el.setInnerContent(seo.ssrStoresHtml, { html: true });
            }
          },
        });

      if (isPlatformStoresPage) {
        rewriter = rewriter
          .on("html", {
            element(el) {
              el.setAttribute("data-platform-view", "stores");
            },
          })
          .on(".coverage-mini-hero-title", {
            element(el) {
              el.tagName = "h2";
            },
          })
          .on("#platform-seo-hubs", {
            element(el) {
              el.remove();
            },
          });
      } else {
        rewriter = rewriter
          .on("#platform-stores-title", {
            element(el) {
              el.tagName = "h2";
            },
          })
          .on("#platform-seo-hubs", {
            element(el) {
              if (seo.ssrHomeHubsHtml) {
                removeHiddenClass(el);
                el.setInnerContent(seo.ssrHomeHubsHtml, { html: true });
              }
            },
          });
      }

      const transformed = rewriter.transform(assetResponse);
      return withSecurityHeaders(
        withRobotsHeader(transformed, hostInfo.isPreviewHost ? "noindex, nofollow" : seo.robots),
        { isLocalHost: hostInfo.isLocalHost }
      );
    }

    // 2. Tenant Storefront / Category / Item Edge SSR & SEO (*.store254.co.ke or custom domain)
    try {
      const tenantHeaders = buildTenantHeaders(url.host, explicitStoreSlug);
      const cacheScope = explicitStoreSlug || hostInfo.hostname;

      const { status, data: storefrontPayload } = await fetchCachedSeoJson<SeoStorefrontPayload>(
        env.API,
        "/api/seo/storefront",
        cacheScope,
        tenantHeaders,
        clientIp,
        ctx,
        60
      );

      if (!storefrontPayload?.tenant) {
        if (status !== 404 && status !== 200) {
          // If the backend threw 500, 502, 503, or 429, do NOT tell Googlebot the store doesn't exist (404)!
          // Return a 503 Service Unavailable with Retry-After so Google retries without deindexing the store.
          return withSecurityHeaders(
            new Response("Storefront temporarily unavailable. Please try again shortly.", {
              status: 503,
              headers: {
                "Content-Type": "text/plain; charset=utf-8",
                "Retry-After": "30",
              },
            }),
            { isLocalHost: hostInfo.isLocalHost }
          );
        }
        const transformed = new HTMLRewriter()
          .on('#platform-hero, .platform-nav-links, #platform-mobile-menu, #footer-platform-links, link[rel="manifest"]', {
            element(el) {
              el.remove();
            },
          })
          .on("head", {
            element(el) {
              el.append('<meta name="robots" content="noindex, nofollow">', { html: true });
            },
          })
          .transform(assetResponse);
        return withSecurityHeaders(withRobotsHeader(transformed, "noindex, nofollow", 404), {
          isLocalHost: hostInfo.isLocalHost,
        });
      }

      let itemDetail: SeoItemDetailPayload | null = null;
      if (route.kind === "item") {
        const detailRes = await fetchCachedSeoJson<SeoItemDetailPayload>(
          env.API,
          `/api/seo/item/${encodeURIComponent(route.slug)}`,
          `${cacheScope}:item:${route.slug}`,
          tenantHeaders,
          clientIp,
          ctx,
          60
        );
        itemDetail = detailRes.data;
      }

      const canonicalOrigin = resolveTenantCanonicalOrigin(url, storefrontPayload.tenant);
      const seo = buildStorefrontSeoData({
        origin: canonicalOrigin,
        route,
        payload: storefrontPayload,
        itemDetail,
        isPreview: hostInfo.isPreviewHost,
      });

      const tenantSettings = parseTenantSettings(storefrontPayload.tenant.settings);
      const ssrLogoUrl = toAbsoluteUrl(tenantSettings.logoUrl, canonicalOrigin);
      const ssrBannerUrl = toAbsoluteUrl(
        tenantSettings.bannerUrl || tenantSettings.heroBannerUrl || tenantSettings.logoUrl,
        canonicalOrigin
      );
      const ssrShareIconUrl = ssrLogoUrl || ssrBannerUrl;

      const directoryHub = getDirectoryHubForBusinessType(storefrontPayload.tenant.businessType);
      const isRentalsTemplate =
        storefrontPayload.tenant.businessType === "RENTALS" ||
        tenantSettings.templateId === "rentals";
      const isRealEstateTemplate =
        !isRentalsTemplate &&
        (storefrontPayload.tenant.businessType === "REAL_ESTATE" ||
          tenantSettings.templateId === "real-estate");
      const usesDedicatedPropertyTemplate = isRentalsTemplate || isRealEstateTemplate;

      if (usesDedicatedPropertyTemplate) {
        const templateShellPath = isRentalsTemplate
          ? "/templates/rentals/storefront.html"
          : "/templates/real-estate/storefront.html";
        const templateAsset = await env.ASSETS.fetch(
          new Request(new URL(templateShellPath, url.origin), {
            method: "GET",
            headers: request.headers,
          })
        );
        const ssrInlineJson = JSON.stringify({
          tenant: storefrontPayload.tenant,
          categories: storefrontPayload.categories || [],
          items: storefrontPayload.items || [],
        })
          .replace(/</g, "\\u003c")
          .replace(/>/g, "\\u003e")
          .replace(/&/g, "\\u0026");

        const dedicatedRewriter = new HTMLRewriter()
          .on('link[rel="icon"], link[rel="apple-touch-icon"]', {
            element(el) {
              if (ssrShareIconUrl) {
                el.setAttribute("href", ssrShareIconUrl);
                el.removeAttribute("type");
                el.removeAttribute("sizes");
              }
            },
          })
          .on("title", {
            element(el) {
              el.setInnerContent(seo.title);
            },
          })
          .on('meta[name="description"]', {
            element(el) {
              el.setAttribute("content", seo.description);
            },
          })
          .on('link[rel="search"]', {
            element(el) {
              el.setAttribute("title", `Search ${storefrontPayload.tenant.name}`);
              el.setAttribute("href", `${canonicalOrigin}/opensearch.xml`);
            },
          })
          .on("head", {
            element(el) {
              el.append(seo.headTagsHtml, { html: true });
              el.append(`<script>window.__STORE254_SSR__=${ssrInlineJson};</script>`, { html: true });
            },
          });

        const transformedTemplate = dedicatedRewriter.transform(templateAsset);
        const templateRobots =
          hostInfo.isPreviewHost || seo.status >= 400 ? "noindex, nofollow" : seo.robots;
        return withSecurityHeaders(
          withRobotsHeader(transformedTemplate, templateRobots, seo.status),
          { isLocalHost: hostInfo.isLocalHost }
        );
      }

      let rewriter = new HTMLRewriter()
        .on('#platform-hero, .platform-nav-links, #platform-mobile-menu, #footer-platform-links, link[rel="manifest"]', {
          element(el) {
            el.remove();
          },
        })
        .on('link[rel="icon"], link[rel="apple-touch-icon"]', {
          element(el) {
            if (ssrShareIconUrl) {
              el.setAttribute("href", ssrShareIconUrl);
              el.removeAttribute("type");
              el.removeAttribute("sizes");
            }
          },
        })
        .on("#header-platform-logo", {
          element(el) {
            if (ssrLogoUrl) {
              el.setAttribute("src", ssrLogoUrl);
              el.setAttribute("alt", storefrontPayload.tenant.name);
            }
          },
        })
        .on("#footer-powered-by", {
          element(el) {
            removeHiddenClass(el);
          },
        })
        .on("#footer-directory-link", {
          element(el) {
            removeHiddenClass(el);
            el.setAttribute("href", directoryHub.href);
            el.setInnerContent(directoryHub.label);
          },
        })
        .on("title", {
          element(el) {
            el.setInnerContent(seo.title);
          },
        })
        .on('meta[name="description"]', {
          element(el) {
            el.setAttribute("content", seo.description);
          },
        })
        .on('link[rel="search"]', {
          element(el) {
            el.setAttribute("title", `Search ${storefrontPayload.tenant.name}`);
            el.setAttribute("href", `${canonicalOrigin}/opensearch.xml`);
          },
        })
        .on("head", {
          element(el) {
            el.append(seo.headTagsHtml, { html: true });
          },
        });

      if (!usesDedicatedPropertyTemplate) {
        rewriter = rewriter
        .on("#store-info-banner", {
          element(el) {
            removeHiddenClass(el);
            const safeCssUrl = sanitizeCssUrl(ssrBannerUrl);
            if (safeCssUrl) {
              const cls = el.getAttribute("class") || "store-banner";
              if (!cls.split(/\s+/).includes("has-banner-image")) {
                el.setAttribute("class", `${cls} has-banner-image`.trim());
              }
              el.setAttribute("style", `--store-banner-image: url("${safeCssUrl}");`);
            }
          },
        })
        .on("#banner-store-avatar", {
          element(el) {
            if (ssrLogoUrl) {
              const cls = el.getAttribute("class") || "store-hero-avatar";
              if (!cls.split(/\s+/).includes("has-logo")) {
                el.setAttribute("class", `${cls} has-logo`.trim());
              }
              el.setInnerContent(
                `<img src="${escapeHtml(ssrLogoUrl)}" alt="${escapeHtml(storefrontPayload.tenant.name)}" class="store-hero-avatar-img" loading="eager" decoding="async">`,
                { html: true }
              );
            } else {
              const initial = (String(storefrontPayload.tenant.name || storefrontPayload.tenant.subdomain || "S").trim().slice(0, 1) || "S").toUpperCase();
              el.setInnerContent(escapeHtml(initial));
            }
          },
        })
        .on("#storefront-view", {
          element(el) {
            removeHiddenClass(el);
            if (seo.ssrItemDetailHtml) {
              el.prepend(seo.ssrItemDetailHtml, { html: true });
            }
          },
        })
        .on("#banner-store-subdomain", {
          element(el) {
            el.setInnerContent(seo.ssrStoreAddress);
          },
        })
        .on("#banner-store-name", {
          element(el) {
            if (seo.downgradeBannerHeading) {
              el.tagName = "p";
            }
            el.setInnerContent(seo.ssrStoreName);
          },
        })
        .on("#banner-store-tagline", {
          element(el) {
            if (seo.ssrStoreTagline) {
              removeHiddenClass(el);
              el.setInnerContent(seo.ssrStoreTagline);
            }
          },
        })
        .on("#banner-store-desc", {
          element(el) {
            el.setInnerContent(seo.ssrStoreDesc);
          },
        })
        .on("#category-pills", {
          element(el) {
            if (seo.ssrCategoryHtml) {
              el.setInnerContent(seo.ssrCategoryHtml, { html: true });
            }
          },
        })
        .on("#items-grid", {
          element(el) {
            if (seo.ssrItemsHtml) {
              el.setInnerContent(seo.ssrItemsHtml, { html: true });
            } else {
              el.setInnerContent(
                `<p class="col-span-full text-sm text-slate-500 py-8 text-center">Browse ${escapeHtml(storefrontPayload.tenant.name)} on Store254.</p>`,
                { html: true }
              );
            }
          },
        });
      }

      const transformed = rewriter.transform(assetResponse);
      const needsNoIndex = hostInfo.isPreviewHost || seo.status >= 400 || seo.robots.startsWith("noindex");
      if (needsNoIndex) {
        const robotsHeader = hostInfo.isPreviewHost || seo.status >= 400 ? "noindex, nofollow" : seo.robots;
        return withSecurityHeaders(withRobotsHeader(transformed, robotsHeader, seo.status), {
          isLocalHost: hostInfo.isLocalHost,
        });
      }
      if (seo.status !== 200) {
        return withSecurityHeaders(withRobotsHeader(transformed, seo.robots, seo.status), {
          isLocalHost: hostInfo.isLocalHost,
        });
      }
      return withSecurityHeaders(withRobotsHeader(transformed, seo.robots), {
        isLocalHost: hostInfo.isLocalHost,
      });
    } catch {
      const fallback = hostInfo.isPreviewHost ? withRobotsHeader(assetResponse, "noindex, nofollow") : assetResponse;
      return withSecurityHeaders(fallback, { isLocalHost: hostInfo.isLocalHost });
    }
  },
};
