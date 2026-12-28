export const PRIMARY_DOMAIN = "store254.co.ke";
export const BING_SITE_AUTH_TOKEN = "AC7BD4DB427A63D2264DB121A7803908";
// IndexNow key (https://www.indexnow.org). Served at /<key>.txt on every host so Bing can verify ownership.
export const INDEXNOW_KEY = "a284a0cb988332f295c2b21ab44ae220";

export function buildIndexNowKeyFile(): string {
  return INDEXNOW_KEY;
}

const SEO_TITLE_MAX = 60;


export function buildItemSeoTitle(itemTitle: string, priceLabel: string, storeName: string, maxLength = SEO_TITLE_MAX): string {
  const name = String(itemTitle || "Product").replace(/\s+/g, " ").trim();
  const primary = priceLabel ? `${name} (${priceLabel})` : name;
  const branded = storeName ? `${primary} | ${storeName}` : primary;
  if (Array.from(branded).length <= maxLength) return branded;
  // A long seller name is less useful than retaining the product name and current price.
  if (Array.from(primary).length <= maxLength) return primary;
  const suffix = priceLabel ? ` (${priceLabel})` : "";
  const room = Math.max(12, maxLength - Array.from(suffix).length - 1);
  const cut = Array.from(name).slice(0, room).join("");
  const lastSpace = cut.lastIndexOf(" ");
  const trimmed = (lastSpace > 12 ? cut.slice(0, lastSpace) : cut).trim();
  return `${trimmed}…${suffix}`;
}

function categoryItemCount(cat: SeoCategory, categories: SeoCategory[], items: SeoItem[]): number {
  const childIds = new Set(categories.filter((c) => c.parentId === cat.id).map((c) => c.id));
  return items.filter((it) => it.categoryId === cat.id || (it.categoryId && childIds.has(it.categoryId))).length;
}

export function buildBingSiteAuthXml(token = BING_SITE_AUTH_TOKEN): string {
  return `<?xml version="1.0"?>\n<users>\n\t<user>${escapeXml(token)}</user>\n</users>\n`;
}

export function buildOpenSearchXml(options: {
  origin: string;
  shortName: string;
  description: string;
  iconUrl?: string;
}): string {
  const cleanOrigin = options.origin.replace(/\/+$/, "");
  const shortName = String(options.shortName || "Store254").trim().slice(0, 16) || "Store254";
  const description = truncateSeoText(options.description || `Search ${shortName} products and services`, 1024);
  const iconUrl = options.iconUrl || `${cleanOrigin}/assets/pwa-icon-192.png`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/" xmlns:moz="http://www.mozilla.org/2006/browser/search/">',
    `  <ShortName>${escapeXml(shortName)}</ShortName>`,
    `  <Description>${escapeXml(description)}</Description>`,
    "  <InputEncoding>UTF-8</InputEncoding>",
    "  <OutputEncoding>UTF-8</OutputEncoding>",
    `  <Image width="192" height="192" type="image/png">${escapeXml(iconUrl)}</Image>`,
    `  <Url type="text/html" method="get" template="${escapeXml(cleanOrigin)}/?q={searchTerms}"/>`,
    `  <moz:SearchForm>${escapeXml(cleanOrigin)}/</moz:SearchForm>`,
    "</OpenSearchDescription>",
    "",
  ].join("\n");
}

function buildSearchEngineAndIconTags(options: {
  origin: string;
  includeBingMeta?: boolean;
  includeIcons?: boolean;
  includeOpenSearch?: boolean;
  openSearchTitle?: string;
}): string {
  const tags: string[] = [];
  if (options.includeBingMeta) {
    tags.push(`<meta name="msvalidate.01" content="${escapeHtml(BING_SITE_AUTH_TOKEN)}">`);
  }
  if (options.includeOpenSearch) {
    tags.push(
      `<link rel="search" type="application/opensearchdescription+xml" title="${escapeHtml(options.openSearchTitle || "Store254")}" href="${escapeHtml(options.origin)}/opensearch.xml">`
    );
  }
  if (options.includeIcons) {
    tags.push(
      `<link rel="icon" type="image/x-icon" href="${escapeHtml(options.origin)}/favicon.ico">`,
      `<link rel="icon" type="image/png" sizes="192x192" href="${escapeHtml(options.origin)}/assets/pwa-icon-192.png">`,
      `<link rel="icon" type="image/webp" href="${escapeHtml(options.origin)}/assets/store254Icon.webp">`,
      `<link rel="apple-touch-icon" sizes="180x180" href="${escapeHtml(options.origin)}/assets/apple-touch-icon.png">`
    );
  }
  return tags.join("\n  ");
}

export interface PlatformStoreSeo {
  id: string;
  name: string;
  subdomain: string;
  customDomain?: string | null;
  businessType?: string;
  currency?: string;
  settings?: Record<string, unknown>;
  itemCount?: number;
  updatedAt?: string | number | Date | null;
  createdAt?: string | number | Date | null;
}

export interface TenantSeo {
  id: string;
  name: string;
  subdomain: string;
  customDomain?: string | null;
  businessType: string;
  currency: string;
  status: string;
  settings?: Record<string, unknown>;
}

export interface SeoCategory {
  id: string;
  name: string;
  slug: string;
  parentId?: string | null;
  description?: string | null;
}

export interface SeoVariant {
  id: string;
  title: string;
  price: number;
  compareAtPrice?: number | null;
  stockQuantity: number;
  options?: Record<string, string>;
}

export interface SeoReview {
  customerName: string;
  rating: number;
  comment?: string | null;
  isVerifiedBuyer?: boolean;
  createdAt?: string | number | Date | null;
}

export interface SeoItem {
  id: string;
  categoryId?: string | null;
  title: string;
  slug: string;
  description?: string | null;
  itemType: "PHYSICAL" | "SERVICE" | "DIGITAL" | string;
  basePrice: number;
  compareAtPrice?: number | null;
  sku?: string | null;
  trackInventory?: boolean;
  stockQuantity: number;
  images?: string[] | null;
  attributes?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  variants?: SeoVariant[];
  reviewCount?: number;
  avgRating?: number;
  updatedAt?: string | number | Date | null;
  createdAt?: string | number | Date | null;
}

export interface SeoStorefrontPayload {
  tenant: TenantSeo;
  categories: SeoCategory[];
  items: SeoItem[];
}

export interface SeoItemDetailPayload {
  tenant: TenantSeo;
  item: SeoItem;
  category: SeoCategory | null;
  reviews: SeoReview[];
}

export type StorefrontRoute =
  | { kind: "home" }
  | { kind: "category"; slug: string }
  | { kind: "item"; slug: string }
  | { kind: "admin" }
  | { kind: "other" };

export interface HostClassification {
  hostname: string;
  isPreviewHost: boolean;
  isLocalHost: boolean;
  isPlatformRoot: boolean;
}

const RESERVED_SUBDOMAINS = new Set([
  "account",
  "accounts",
  "admin",
  "administrator",
  "api",
  "app",
  "assets",
  "auth",
  "bank",
  "billing",
  "cdn",
  "cdn1",
  "cdn2",
  "checkout",
  "dashboard",
  "directory",
  "docs",
  "ftp",
  "help",
  "login",
  "m-pesa",
  "mail",
  "media",
  "mpesa",
  "ns1",
  "ns2",
  "oauth",
  "official",
  "pay",
  "payment",
  "payments",
  "portal",
  "register",
  "root",
  "safaricom",
  "security",
  "shop",
  "signin",
  "signup",
  "sso",
  "static",
  "status",
  "statuspage",
  "store",
  "store254",
  "stores",
  "support",
  "sysadmin",
  "system",
  "trust",
  "verify",
  "wallet",
  "webhook",
  "webhooks",
  "webmail",
  "www",
]);

export const DIRECTORY_PAGE_SIZE = 100;

export const DIRECTORY_CATEGORIES: ReadonlyArray<{ slug: string; label: string; enumType: string }> = [
  { slug: "retail", label: "Retail", enumType: "RETAIL" },
  { slug: "fashion", label: "Fashion & Footwear", enumType: "FASHION" },
  { slug: "electronics", label: "Electronics", enumType: "ELECTRONICS" },
  { slug: "beauty", label: "Beauty & Salons", enumType: "BEAUTY" },
  { slug: "food-beverage", label: "Food & Groceries", enumType: "FOOD_BEVERAGE" },
  { slug: "furniture", label: "Furniture & Decor", enumType: "FURNITURE" },
  { slug: "hardware", label: "Hardware & Building", enumType: "BUILDING_HARDWARE" },
  { slug: "pharmacy", label: "Pharmacy & Health", enumType: "PHARMACY_HEALTH" },
  { slug: "agriculture", label: "Agrovets & Farming", enumType: "AGRICULTURE" },
  { slug: "automotive", label: "Auto Spares & Motors", enumType: "AUTOMOTIVE" },
  { slug: "real-estate", label: "Real Estate & Rentals", enumType: "REAL_ESTATE" },
  { slug: "services", label: "Services", enumType: "SERVICES" },
  { slug: "digital-tech", label: "Digital & Tech", enumType: "DIGITAL_TECH" },
  { slug: "events-hospitality", label: "Events & Hospitality", enumType: "EVENTS_HOSPITALITY" },
  { slug: "education", label: "Books & Education", enumType: "EDUCATION" },
  { slug: "kids-baby", label: "Baby & Kids", enumType: "KIDS_BABY" },
  { slug: "sports-fitness", label: "Sports & Fitness", enumType: "SPORTS_FITNESS" },
  { slug: "wholesale", label: "Wholesale & B2B", enumType: "WHOLESALE_B2B" },
  { slug: "logistics", label: "Logistics & Courier", enumType: "LOGISTICS_DELIVERY" },
  { slug: "portfolio", label: "Portfolios & Creatives", enumType: "PORTFOLIO" },
  { slug: "transport-rides", label: "Bodaboda & Taxi Rides", enumType: "TRANSPORT_RIDES" },
  { slug: "general", label: "General", enumType: "GENERAL" },
];

export function filterIndexableStores(stores: PlatformStoreSeo[] = []): PlatformStoreSeo[] {
  return stores.filter((store) => {
    if (!store?.subdomain) return false;
    if (String(store.id || "").startsWith("tenant-demo-")) return false;
    if (typeof store.itemCount === "number" && store.itemCount <= 0) return false;
    return true;
  });
}

export function getDirectoryHubForBusinessType(businessType?: string | null): {
  href: string;
  label: string;
  slug: string;
} {
  const normalized = String(businessType || "").trim().toUpperCase();
  const match = DIRECTORY_CATEGORIES.find((cat) => cat.enumType === normalized);
  if (match) {
    return {
      href: `https://${PRIMARY_DOMAIN}/directory/${match.slug}`,
      label: `More ${match.label} Stores`,
      slug: match.slug,
    };
  }
  return {
    href: `https://${PRIMARY_DOMAIN}/directory`,
    label: "Store254 Directory",
    slug: "",
  };
}

const SUBDOMAIN_REGEX = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;

export function sanitizeSlug(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw.trim().toLowerCase();
  if (!SUBDOMAIN_REGEX.test(cleaned) || RESERVED_SUBDOMAINS.has(cleaned)) return "";
  return cleaned;
}

export function extractTenantSubdomain(
  rawHostname: string,
  primaryDomain = PRIMARY_DOMAIN
): string | null {
  const hostname = rawHostname.split(":")[0].toLowerCase().trim();
  const normalizedDomain = primaryDomain.toLowerCase().trim();
  const suffix = `.${normalizedDomain}`;
  if (hostname.endsWith(suffix)) {
    const sub = hostname.slice(0, -suffix.length);
    const sanitized = sanitizeSlug(sub);
    return sanitized || null;
  }
  if (hostname.endsWith(".localhost")) {
    const sub = hostname.slice(0, -".localhost".length);
    const sanitized = sanitizeSlug(sub);
    return sanitized || null;
  }
  return null;
}

export function classifyHost(rawHostname: string): HostClassification {
  const hostname = rawHostname.toLowerCase().trim();
  const isPreviewHost = hostname.endsWith(".workers.dev") || hostname.endsWith(".pages.dev");
  const isLocalHost =
    hostname === "localhost" || hostname === "127.0.0.1" || hostname.endsWith(".localhost");
  const isPlatformRoot =
    hostname === PRIMARY_DOMAIN ||
    hostname === `www.${PRIMARY_DOMAIN}` ||
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    isPreviewHost;

  return {
    hostname,
    isPreviewHost,
    isLocalHost,
    isPlatformRoot,
  };
}

export function parseStorefrontRoute(pathname: string): StorefrontRoute {
  const normalized = pathname || "/";
  if (normalized === "/" || normalized === "/index.html") {
    return { kind: "home" };
  }

  if (
    normalized === "/admin" ||
    normalized === "/admin/" ||
    normalized === "/admin.html" ||
    normalized === "/super-admin" ||
    normalized === "/super-admin/" ||
    normalized === "/super-admin.html" ||
    normalized === "/super-admin-login" ||
    normalized === "/super-admin-login/" ||
    normalized === "/super-admin-login.html"
  ) {
    return { kind: "admin" };
  }

  const categoryMatch = normalized.match(/^\/category\/([^/]+)\/?$/);
  if (categoryMatch) {
    try {
      return { kind: "category", slug: decodeURIComponent(categoryMatch[1]) };
    } catch {
      return { kind: "other" };
    }
  }

  const itemMatch = normalized.match(/^\/item\/([^/]+)\/?$/);
  if (itemMatch) {
    try {
      return { kind: "item", slug: decodeURIComponent(itemMatch[1]) };
    } catch {
      return { kind: "other" };
    }
  }

  return { kind: "other" };
}

export function resolveTenantCanonicalOrigin(requestUrl: URL, tenant?: Pick<TenantSeo, "subdomain" | "customDomain"> | null): string {
  const hostInfo = classifyHost(requestUrl.hostname);
  if (tenant?.customDomain && hostInfo.hostname === tenant.customDomain.toLowerCase()) {
    return `https://${tenant.customDomain.toLowerCase()}`;
  }
  if (tenant?.subdomain) {
    if (hostInfo.isLocalHost && requestUrl.hostname.endsWith(".localhost")) {
      return requestUrl.origin;
    }
    return `https://${tenant.subdomain}.${PRIMARY_DOMAIN}`;
  }
  if (!hostInfo.isPlatformRoot) {
    return `https://${hostInfo.hostname}`;
  }
  return `https://${PRIMARY_DOMAIN}`;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return ch;
    }
  });
}

export function escapeXml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&apos;";
      default:
        return ch;
    }
  });
}

export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function truncateSeoText(text: string, maxLength = 158): string {
  const normalized = String(text || "").replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  const sliced = normalized.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export function formatIsoDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === "number") {
    const ms = value < 1_000_000_000_000 ? value * 1000 : value;
    date = new Date(ms);
  } else {
    const num = Number(value);
    if (!Number.isNaN(num) && String(value).trim() !== "") {
      date = new Date(num < 1_000_000_000_000 ? num * 1000 : num);
    } else {
      date = new Date(String(value));
    }
  }
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function toAbsoluteUrl(rawUrl: unknown, origin: string): string {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed || /^data:/i.test(trimmed) || /^javascript:/i.test(trimmed)) return "";
  if (trimmed.startsWith("/")) return `${origin}${trimmed}`;
  if (trimmed.startsWith("./")) return `${origin}/${trimmed.slice(2)}`;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
  } catch {
    return "";
  }
}

export function sanitizeCssUrl(rawUrl: unknown, origin?: string): string {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("//")) return "";
  const resolved = origin ? toAbsoluteUrl(trimmed, origin) : trimmed;
  if (!resolved) return "";
  if (!/^https?:\/\//i.test(resolved) && !/^\/api\/media\/[^\s'"\\()\r\n]+$/i.test(resolved)) {
    return "";
  }
  try {
    if (/^https?:\/\//i.test(resolved)) {
      const parsed = new URL(resolved);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    }
  } catch {
    return "";
  }
  return resolved.replace(/['"\\()\r\n\s]/g, (ch) =>
    `%${ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`
  );
}

function parseSettings(raw: unknown): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof raw === "object" ? (raw as Record<string, any>) : {};
}

function buildSocialSameAs(socialLinks: unknown): string[] {
  if (!socialLinks || typeof socialLinks !== "object") return [];
  const links = socialLinks as Record<string, unknown>;
  const profiles: Record<string, string> = {
    instagram: "https://www.instagram.com/",
    facebook: "https://www.facebook.com/",
    tiktok: "https://www.tiktok.com/@",
    twitter: "https://x.com/",
  };
  const results: string[] = [];
  for (const [key, raw] of Object.entries(links)) {
    const val = typeof raw === "string" ? raw.trim() : "";
    if (!val) continue;
    if (/^https?:\/\//i.test(val)) {
      results.push(val);
      continue;
    }
    if (key === "whatsapp") {
      const phone = val.replace(/\D/g, "");
      if (phone) results.push(`https://wa.me/${phone}`);
      continue;
    }
    const base = profiles[key];
    const handle = val.replace(/^@/, "").replace(/^\/+|\/+$/g, "");
    if (base && handle) {
      results.push(`${base}${encodeURIComponent(handle)}`);
    }
  }
  return results;
}

function resolveStoreOriginForPlatform(store: Pick<PlatformStoreSeo, "subdomain" | "customDomain">): string {
  if (store.customDomain) {
    return `https://${store.customDomain.toLowerCase()}`;
  }
  return `https://${store.subdomain}.${PRIMARY_DOMAIN}`;
}

export function buildRobotsTxt(options: {
  isPreview: boolean;
  canonicalOrigin: string;
  stores?: PlatformStoreSeo[];
  includePlatformIndex?: boolean;
}): string {
  if (options.isPreview) {
    return "User-agent: *\nDisallow: /\n";
  }

  const lines = [
    "User-agent: *",
    "Allow: /",
    "Allow: /api/media/",
    "Allow: /api/platform/stores",
    "Allow: /api/platform/search/",
    "Allow: /api/platform/locations/",
    "Allow: /api/platform/google-config",
    "Allow: /api/platform/me",
    "Allow: /api/store",
    "Allow: /api/categories",
    "Allow: /api/filters",
    "Allow: /api/items",
    "Disallow: /api/",
    "Disallow: /auth/",
    "Disallow: /admin",
    "Disallow: /admin.html",
    "Disallow: /super-admin",
    "Disallow: /super-admin.html",
    "Disallow: /super-admin-login",
    "Disallow: /super-admin-login.html",
    "Disallow: /offline.html",
    "Disallow: /cdn-cgi/",
    "",
  ];

  if (options.includePlatformIndex) {
    lines.push(`Sitemap: ${options.canonicalOrigin}/sitemap-index.xml`);
    lines.push(`Sitemap: ${options.canonicalOrigin}/sitemap.xml`);
    const seen = new Set<string>();
    // Keep robots.txt comfortably below Google's 500 KiB limit; sitemap-index.xml holds up to 50,000 sitemaps.
    const MAX_ROBOTS_STORE_SITEMAPS = 2000;
    for (const store of filterIndexableStores(options.stores || [])) {
      if (seen.size >= MAX_ROBOTS_STORE_SITEMAPS) break;
      const storeOrigin = resolveStoreOriginForPlatform(store);
      const sitemapUrl = `${storeOrigin}/sitemap.xml`;
      if (!seen.has(sitemapUrl)) {
        seen.add(sitemapUrl);
        lines.push(`Sitemap: ${sitemapUrl}`);
      }
    }
  } else {
    lines.push(`Sitemap: ${options.canonicalOrigin}/sitemap.xml`);
  }

  return `${lines.join("\n")}\n`;
}

export function buildPlatformSitemapXml(stores: PlatformStoreSeo[] = []): string {
  const origin = `https://${PRIMARY_DOMAIN}`;
  const indexableStores = filterIndexableStores(stores);
  const latestTimestamp = indexableStores
    .map((s) => formatIsoDate(s.updatedAt || s.createdAt))
    .filter((d): d is string => Boolean(d))
    .sort()
    .pop();

  const urls: string[] = [
    [
      "  <url>",
      `    <loc>${escapeXml(origin)}/</loc>`,
      latestTimestamp ? `    <lastmod>${escapeXml(latestTimestamp)}</lastmod>` : "",
      "    <changefreq>daily</changefreq>",
      "    <priority>1.0</priority>",
      `    <image:image><image:loc>${escapeXml(origin)}/assets/store254Logo.webp</image:loc></image:image>`,
      "  </url>",
    ]
      .filter(Boolean)
      .join("\n"),
    [
      "  <url>",
      `    <loc>${escapeXml(origin)}/stores</loc>`,
      latestTimestamp ? `    <lastmod>${escapeXml(latestTimestamp)}</lastmod>` : "",
      "    <changefreq>daily</changefreq>",
      "    <priority>0.9</priority>",
      "  </url>",
    ]
      .filter(Boolean)
      .join("\n"),
    [
      "  <url>",
      `    <loc>${escapeXml(origin)}/about</loc>`,
      "    <changefreq>monthly</changefreq>",
      "    <priority>0.7</priority>",
      "  </url>",
    ].join("\n"),
    [
      "  <url>",
      `    <loc>${escapeXml(origin)}/terms</loc>`,
      "    <changefreq>monthly</changefreq>",
      "    <priority>0.6</priority>",
      "  </url>",
    ].join("\n"),
    [
      "  <url>",
      `    <loc>${escapeXml(origin)}/privacy</loc>`,
      "    <changefreq>monthly</changefreq>",
      "    <priority>0.6</priority>",
      "  </url>",
    ].join("\n"),
  ];

  const totalDirPages = Math.max(1, Math.ceil(indexableStores.length / DIRECTORY_PAGE_SIZE));
  for (let p = 1; p <= totalDirPages; p++) {
    const loc = p === 1 ? `${origin}/directory` : `${origin}/directory?page=${p}`;
    urls.push(
      [
        "  <url>",
        `    <loc>${escapeXml(loc)}</loc>`,
        latestTimestamp ? `    <lastmod>${escapeXml(latestTimestamp)}</lastmod>` : "",
        "    <changefreq>daily</changefreq>",
        `    <priority>${p === 1 ? "0.9" : "0.7"}</priority>`,
        "  </url>",
      ]
        .filter(Boolean)
        .join("\n")
    );
  }

  for (const cat of DIRECTORY_CATEGORIES) {
    const catCount = indexableStores.filter(
      (s) => String(s.businessType || "GENERAL").toUpperCase() === cat.enumType
    ).length;
    if (catCount === 0) continue;
    const catPages = Math.max(1, Math.ceil(catCount / DIRECTORY_PAGE_SIZE));
    for (let p = 1; p <= catPages; p++) {
      const loc = p === 1 ? `${origin}/directory/${cat.slug}` : `${origin}/directory/${cat.slug}?page=${p}`;
      urls.push(
        [
          "  <url>",
          `    <loc>${escapeXml(loc)}</loc>`,
          latestTimestamp ? `    <lastmod>${escapeXml(latestTimestamp)}</lastmod>` : "",
          "    <changefreq>daily</changefreq>",
          `    <priority>${p === 1 ? "0.8" : "0.6"}</priority>`,
          "  </url>",
        ]
          .filter(Boolean)
          .join("\n")
      );
    }
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...urls,
    "</urlset>",
  ].join("\n");
}

export function buildPlatformSitemapIndexXml(stores: PlatformStoreSeo[] = []): string {
  const indexableStores = filterIndexableStores(stores);
  const rootOrigin = `https://${PRIMARY_DOMAIN}`;
  const latestTimestamp = indexableStores
    .map((s) => formatIsoDate(s.updatedAt || s.createdAt))
    .filter((d): d is string => Boolean(d))
    .sort()
    .pop();
  const entries = [
    [
      "  <sitemap>",
      `    <loc>${escapeXml(rootOrigin)}/sitemap.xml</loc>`,
      latestTimestamp ? `    <lastmod>${escapeXml(latestTimestamp)}</lastmod>` : "",
      "  </sitemap>",
    ]
      .filter(Boolean)
      .join("\n"),
  ];

  const seenOrigins = new Set<string>();
  const MAX_SITEMAP_INDEX_ENTRIES = 49999;
  for (const store of indexableStores) {
    if (seenOrigins.size >= MAX_SITEMAP_INDEX_ENTRIES) break;
    if (!store?.subdomain) continue;
    const storeOrigin = resolveStoreOriginForPlatform(store);
    if (seenOrigins.has(storeOrigin)) continue;
    seenOrigins.add(storeOrigin);
    const lastmod = formatIsoDate(store.updatedAt || store.createdAt);
    entries.push(
      [
        "  <sitemap>",
        `    <loc>${escapeXml(storeOrigin)}/sitemap.xml</loc>`,
        lastmod ? `    <lastmod>${escapeXml(lastmod)}</lastmod>` : "",
        "  </sitemap>",
      ]
        .filter(Boolean)
        .join("\n")
    );
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    "</sitemapindex>",
  ].join("\n");
}

export function buildStorefrontSitemapXml(origin: string, payload: SeoStorefrontPayload): string {
  const { tenant, categories = [], items = [] } = payload;
  if (items.length === 0) {
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
      "</urlset>",
    ].join("\n");
  }
  const settings = parseSettings(tenant.settings);
  const storeImage = toAbsoluteUrl(settings.bannerUrl || settings.logoUrl, origin);
  const latestStoreMod = items
    .map((it) => formatIsoDate(it.updatedAt || it.createdAt))
    .filter((d): d is string => Boolean(d))
    .sort()
    .pop();
  const urls: string[] = [];

  urls.push(
    [
      "  <url>",
      `    <loc>${escapeXml(origin)}/</loc>`,
      latestStoreMod ? `    <lastmod>${escapeXml(latestStoreMod)}</lastmod>` : "",
      "    <changefreq>daily</changefreq>",
      "    <priority>1.0</priority>",
      storeImage
        ? `    <image:image><image:loc>${escapeXml(storeImage)}</image:loc><image:title>${escapeXml(tenant.name)}</image:title></image:image>`
        : "",
      "  </url>",
    ]
      .filter(Boolean)
      .join("\n")
  );

  const childCategoryMap = new Map<string, Set<string>>();
  for (const cat of categories) {
    if (cat.parentId) {
      const set = childCategoryMap.get(cat.parentId) || new Set<string>();
      set.add(cat.id);
      childCategoryMap.set(cat.parentId, set);
    }
  }

  for (const cat of categories) {
    if (!cat.slug) continue;
    // Empty categories are thin pages (noindexed in SSR), so keep them out of the sitemap.
    if (categoryItemCount(cat, categories, items) === 0) continue;
    const childIds = childCategoryMap.get(cat.id);
    const catLastMod = items
      .filter((it) => it.categoryId === cat.id || (it.categoryId && childIds?.has(it.categoryId)))
      .map((it) => formatIsoDate(it.updatedAt || it.createdAt))
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop();
    urls.push(
      [
        "  <url>",
        `    <loc>${escapeXml(`${origin}/category/${encodeURIComponent(cat.slug)}`)}</loc>`,
        catLastMod ? `    <lastmod>${escapeXml(catLastMod)}</lastmod>` : "",
        "    <changefreq>weekly</changefreq>",
        "    <priority>0.8</priority>",
        "  </url>",
      ]
        .filter(Boolean)
        .join("\n")
    );
  }

  for (const item of items) {
    if (!item.slug) continue;
    const lastmod = formatIsoDate(item.updatedAt || item.createdAt);
    const images = Array.isArray(item.images)
      ? item.images.map((img) => toAbsoluteUrl(img, origin)).filter(Boolean).slice(0, 5)
      : [];

    urls.push(
      [
        "  <url>",
        `    <loc>${escapeXml(`${origin}/item/${encodeURIComponent(item.slug)}`)}</loc>`,
        lastmod ? `    <lastmod>${escapeXml(lastmod)}</lastmod>` : "",
        "    <changefreq>weekly</changefreq>",
        "    <priority>0.9</priority>",
        ...images.map(
          (img) =>
            `    <image:image><image:loc>${escapeXml(img)}</image:loc><image:title>${escapeXml(item.title)}</image:title></image:image>`
        ),
        "  </url>",
      ]
        .filter(Boolean)
        .join("\n")
    );
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...urls,
    "</urlset>",
  ].join("\n");
}

const SCHEMA_STORE_TYPES: Record<string, string> = {
  ELECTRONICS: "ElectronicsStore",
  DIGITAL_TECH: "ComputerStore",
  FURNITURE: "FurnitureStore",
  BUILDING_HARDWARE: "HardwareStore",
  FASHION: "ClothingStore",
  BEAUTY: "HealthAndBeautyBusiness",
  FOOD_BEVERAGE: "Restaurant",
  PHARMACY_HEALTH: "Pharmacy",
  AUTOMOTIVE: "AutoPartsStore",
  REAL_ESTATE: "RealEstateAgent",
  EDUCATION: "BookStore",
  SPORTS_FITNESS: "SportingGoodsStore",
  WHOLESALE_B2B: "WholesaleStore",
  SERVICES: "ProfessionalService",
  LOGISTICS_DELIVERY: "MovingCompany",
  PORTFOLIO: "ProfessionalService",
  TRANSPORT_RIDES: "TaxiService",
  RETAIL: "Store",
};

function isPortfolioItemSeo(
  item: SeoItem,
  tenant?: Pick<TenantSeo, "businessType" | "settings"> | null,
  parsedSettings?: Record<string, any>
): boolean {
  const settings = parsedSettings || parseSettings(tenant?.settings);
  return Boolean(
    settings?.portfolioMode ||
      String(tenant?.businessType || "").toUpperCase() === "PORTFOLIO" ||
      item?.metadata?.isPortfolioProject ||
      Number(item?.basePrice) === 0
  );
}

function getSchemaStoreType(businessType: string | undefined): string {
  return SCHEMA_STORE_TYPES[String(businessType || "").toUpperCase()] || "OnlineStore";
}

function getItemAvailabilityUrl(item: SeoItem): string {
  if (item.itemType === "SERVICE" || item.itemType === "DIGITAL") {
    return "https://schema.org/InStock";
  }
  const hasVariantStock =
    Array.isArray(item.variants) && item.variants.some((v) => Number(v.stockQuantity) > 0);
  if (item.trackInventory === false || Number(item.stockQuantity) > 0 || hasVariantStock) {
    return "https://schema.org/InStock";
  }
  return "https://schema.org/OutOfStock";
}

function buildStoreSchemaNode(origin: string, tenant: TenantSeo): Record<string, unknown> {
  const settings = parseSettings(tenant.settings);
  const logo = toAbsoluteUrl(settings.logoUrl, origin) || `${origin}/assets/store254Icon.webp`;
  const banner = toAbsoluteUrl(settings.bannerUrl, origin) || logo;
  const phone = settings.contactPhone || settings.phone || "";
  const email = settings.contactEmail || "";
  const physicalAddress = settings.physicalAddress || "";
  const sameAs = buildSocialSameAs(settings.socialLinks);

  const isPortfolioStore = Boolean(
    settings?.portfolioMode || String(tenant.businessType || "").toUpperCase() === "PORTFOLIO"
  );
  const node: Record<string, unknown> = {
    "@type": getSchemaStoreType(tenant.businessType),
    "@id": `${origin}/#store`,
    name: tenant.name,
    alternateName: [tenant.subdomain, `${tenant.subdomain}.${PRIMARY_DOMAIN}`],
    url: `${origin}/`,
    description:
      settings.description ||
      settings.tagline ||
      (isPortfolioStore
        ? `Explore portfolio projects and creative work from ${tenant.name} on Store254.`
        : `Shop directly from ${tenant.name} on Store254 with instant M-Pesa checkout.`),
    image: banner,
    logo,
    ...(isPortfolioStore ? {} : { paymentAccepted: "M-Pesa", currenciesAccepted: tenant.currency || "KES" }),
    memberOf: {
      "@type": "Organization",
      "@id": `https://${PRIMARY_DOMAIN}/#organization`,
      name: "Store254",
      url: `https://${PRIMARY_DOMAIN}/`,
    },
  };

  if (phone) node.telephone = String(phone);
  if (email) node.email = String(email);
  if (sameAs.length > 0) node.sameAs = sameAs;
  node.address = physicalAddress
    ? {
        "@type": "PostalAddress",
        streetAddress: String(physicalAddress),
        addressCountry: "KE",
      }
    : {
        "@type": "PostalAddress",
        addressCountry: "KE",
      };

  return node;
}

function buildItemSchemaNode(
  origin: string,
  tenant: TenantSeo,
  item: SeoItem,
  categoryName: string | null,
  reviews: SeoReview[] = []
): Record<string, unknown> {
  const currency = tenant.currency || "KES";
  const settings = parseSettings(tenant.settings);
  const itemUrl = `${origin}/item/${encodeURIComponent(item.slug)}`;
  const rawImages = Array.isArray(item.images)
    ? item.images.map((img) => toAbsoluteUrl(img, origin)).filter(Boolean)
    : [];
  const fallbackStoreImg = toAbsoluteUrl(settings.bannerUrl || settings.logoUrl, origin);
  const images = rawImages.length > 0 ? rawImages : fallbackStoreImg ? [fallbackStoreImg] : [`${origin}/assets/store254Logo.webp`];
  const attrs = item.attributes && typeof item.attributes === "object" ? item.attributes : {};
  const brandName = typeof attrs.brand === "string" && attrs.brand.trim() ? attrs.brand.trim() : tenant.name;
  const isPortfolio = isPortfolioItemSeo(item, tenant, settings);
  const cleanDescription =
    (typeof item.description === "string" && item.description.trim()) ||
    (isPortfolio
      ? `${item.title} — Portfolio project by ${tenant.name}.`
      : `${item.title} offered by ${tenant.name} (${currency} ${Number(item.basePrice).toLocaleString()}).`);

  if (isPortfolio) {
    const projectUrl =
      typeof item.metadata?.projectUrl === "string" && /^https?:\/\//i.test(item.metadata.projectUrl.trim())
        ? item.metadata.projectUrl.trim()
        : "";
    const workSchema: Record<string, unknown> = {
      "@type": "CreativeWork",
      "@id": `${itemUrl}#project`,
      name: item.title,
      description: cleanDescription,
      url: itemUrl,
      image: images,
      creator: {
        "@id": `${origin}/#store`,
        "@type": "Organization",
        name: tenant.name,
        url: `${origin}/`,
      },
      ...(categoryName ? { genre: categoryName } : {}),
      ...(projectUrl ? { sameAs: projectUrl } : {}),
    };
    if ((item.reviewCount || 0) > 0 && (item.avgRating || 0) > 0) {
      workSchema.aggregateRating = {
        "@type": "AggregateRating",
        ratingValue: String(item.avgRating),
        reviewCount: String(item.reviewCount),
        bestRating: "5",
        worstRating: "1",
      };
    }
    return workSchema;
  }

  const variants = Array.isArray(item.variants) ? item.variants : [];
  const variantPrices = variants.map((v) => Number(v.price)).filter((p) => Number.isFinite(p) && p > 0);
  const minPrice = variantPrices.length > 0 ? Math.min(item.basePrice, ...variantPrices) : item.basePrice;
  const maxPrice = variantPrices.length > 0 ? Math.max(item.basePrice, ...variantPrices) : item.basePrice;
  const availability = getItemAvailabilityUrl(item);

  const offer =
    variantPrices.length > 0 && maxPrice > minPrice
      ? {
          "@type": "AggregateOffer",
          url: itemUrl,
          priceCurrency: currency,
          lowPrice: String(minPrice),
          highPrice: String(maxPrice),
          offerCount: variants.length,
          availability,
          seller: {
            "@type": "Organization",
            name: tenant.name,
            url: `${origin}/`,
          },
        }
      : {
          "@type": "Offer",
          url: itemUrl,
          priceCurrency: currency,
          price: String(item.basePrice),
          availability,
          ...(item.itemType !== "SERVICE" ? { itemCondition: "https://schema.org/NewCondition" } : {}),
          seller: {
            "@type": "Organization",
            name: tenant.name,
            url: `${origin}/`,
          },
        };

  if (tenant.businessType === "REAL_ESTATE" || tenant.settings?.templateId === "real-estate") {
    const attrs = (item.attributes || {}) as Record<string, unknown>;
    const listingSchema: Record<string, unknown> = {
      "@type": "RealEstateListing",
      "@id": `${itemUrl}#listing`,
      name: item.title,
      description: cleanDescription,
      url: itemUrl,
      image: images,
      offers: offer,
      ...(attrs.location
        ? {
            address: {
              "@type": "PostalAddress",
              addressLocality: String(attrs.location),
              addressCountry: "KE",
            },
          }
        : {}),
    };
    return listingSchema;
  }

  if (item.itemType === "SERVICE") {
    const serviceSchema: Record<string, unknown> = {
      "@type": "Service",
      "@id": `${itemUrl}#service`,
      name: item.title,
      description: cleanDescription,
      url: itemUrl,
      image: images,
      serviceType: categoryName || item.title,
      category: categoryName || "Services",
      provider: {
        "@id": `${origin}/#store`,
        "@type": "LocalBusiness",
        name: tenant.name,
        url: `${origin}/`,
      },
      areaServed: {
        "@type": "Country",
        name: "Kenya",
      },
      offers: offer,
    };
    if ((item.reviewCount || 0) > 0 && (item.avgRating || 0) > 0) {
      serviceSchema.aggregateRating = {
        "@type": "AggregateRating",
        ratingValue: String(item.avgRating),
        reviewCount: String(item.reviewCount),
        bestRating: "5",
        worstRating: "1",
      };
    }
    return serviceSchema;
  }

  const productSchema: Record<string, unknown> = {
    "@type": "Product",
    "@id": `${itemUrl}#product`,
    name: item.title,
    description: cleanDescription,
    url: itemUrl,
    image: images,
    sku: item.sku || item.id,
    brand: {
      "@type": "Brand",
      name: brandName,
    },
    ...(categoryName ? { category: categoryName } : {}),
    offers: offer,
  };

  if ((item.reviewCount || 0) > 0 && (item.avgRating || 0) > 0) {
    productSchema.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: String(item.avgRating),
      reviewCount: String(item.reviewCount),
      bestRating: "5",
      worstRating: "1",
    };
  }

  const nonEmptyReviews = reviews.filter((r) => typeof r.comment === "string" && r.comment.trim()).slice(0, 5);
  if (nonEmptyReviews.length > 0) {
    productSchema.review = nonEmptyReviews.map((rev) => ({
      "@type": "Review",
      author: {
        "@type": "Person",
        name: rev.customerName,
      },
      reviewRating: {
        "@type": "Rating",
        ratingValue: String(rev.rating),
        bestRating: "5",
        worstRating: "1",
      },
      reviewBody: rev.comment,
      ...(formatIsoDate(rev.createdAt) ? { datePublished: formatIsoDate(rev.createdAt) } : {}),
    }));
  }

  return productSchema;
}

function buildStoreDirectoryCardHtml(store: PlatformStoreSeo, origin: string): string {
  const settings = parseSettings(store.settings);
  const href = `${resolveStoreOriginForPlatform(store)}/`;
  const desc = escapeHtml(
    settings.description || settings.tagline || "Browse products & services and pay directly via M-Pesa."
  );
  const initial = escapeHtml((store.name || "S").trim().slice(0, 1).toUpperCase());
  const badge = escapeHtml((store.businessType || "Store").replace(/_/g, " "));
  const bannerUrl = sanitizeCssUrl(settings.bannerUrl, origin);
  const logoUrl = toAbsoluteUrl(settings.logoUrl, origin);
  const coverStyle = bannerUrl
    ? `style="background-image: linear-gradient(180deg, rgba(16, 30, 22, 0.2), rgba(16, 30, 22, 0.72)), url('${escapeHtml(bannerUrl)}'); background-size: cover; background-position: center;"`
    : "";
  const avatar = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(store.name)}" loading="lazy" decoding="async" class="w-full h-full object-cover rounded-full">`
    : initial;

  return `
    <a href="${escapeHtml(href)}" class="platform-store-card bg-white rounded-xl border border-slate-200 hover:border-emerald-500 hover:shadow-lg transition-all cursor-pointer text-left group flex flex-col justify-between no-underline overflow-hidden">
      <div>
        <div class="platform-store-cover${bannerUrl ? " has-hero-photo" : ""}" ${coverStyle}>
          <span class="platform-store-avatar">${avatar}</span>
          <small>${badge}</small>
        </div>
        <div class="platform-store-details">
          <div>
            <h4 class="font-bold text-slate-900 group-hover:text-emerald-600 transition-colors truncate text-sm sm:text-base">${escapeHtml(store.name)}</h4>
            <span class="text-xs text-slate-400 font-mono truncate block mt-0.5">${escapeHtml(store.subdomain)}.${PRIMARY_DOMAIN}</span>
          </div>
          <p class="text-xs sm:text-[13px] text-slate-600 line-clamp-2 leading-relaxed mt-1.5">${desc}</p>
        </div>
      </div>
      <div class="platform-store-card-footer mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs sm:text-sm font-bold text-emerald-600">
        <span class="flex items-center gap-1.5 text-xs sm:text-sm">Visit Storefront</span>
        <span class="platform-store-live-pill">Open</span>
      </div>
    </a>
  `;
}

export function buildPlatformSeoData(
  stores: PlatformStoreSeo[],
  isPreview: boolean,
  options: { view?: "home" | "stores" } = {}
): {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  headTagsHtml: string;
  ssrStoresHtml: string;
  ssrHomeHubsHtml: string;
} {
  const view = options.view === "stores" ? "stores" : "home";
  const indexableStores = filterIndexableStores(stores);
  const origin = `https://${PRIMARY_DOMAIN}`;
  const isStoresView = view === "stores";
  const title = isStoresView
    ? "Active Kenyan Storefronts | Store254"
    : "Shop and Compare Prices in Kenya | Store254";
  const description = isStoresView
    ? "Browse verified independent Kenyan online stores across counties and towns on Store254."
    : "Find products and services from Kenyan sellers, compare listed prices, and shop directly with local stores on Store254.";
  const canonicalUrl = isStoresView ? `${origin}/stores` : `${origin}/`;
  const robots = isPreview
    ? "noindex, nofollow"
    : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
  const ogImage = `${origin}/assets/store254Logo.webp`;

  const itemListNode =
    indexableStores.length > 0
      ? [
          {
            "@type": "ItemList",
            name: "Active Storefronts on Store254",
            numberOfItems: Math.min(indexableStores.length, 50),
            itemListElement: indexableStores.slice(0, 50).map((s, idx) => {
              const settings = parseSettings(s.settings);
              const storeUrl = `${resolveStoreOriginForPlatform(s)}/`;
              return {
                "@type": "ListItem",
                position: idx + 1,
                url: storeUrl,
                name: s.name,
                description: settings.description || settings.tagline || `Online store on ${s.subdomain}.${PRIMARY_DOMAIN}`,
              };
            }),
          },
        ]
      : [];

  const graph = {
    "@context": "https://schema.org",
    "@graph": isStoresView
      ? [
          {
            "@type": "CollectionPage",
            "@id": `${canonicalUrl}#webpage`,
            url: canonicalUrl,
            name: title,
            description,
            inLanguage: "en-KE",
            isPartOf: { "@id": `${origin}/#website` },
            about: { "@id": `${origin}/#organization` },
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Store254", item: `${origin}/` },
              { "@type": "ListItem", position: 2, name: "Active Storefronts", item: canonicalUrl },
            ],
          },
          ...itemListNode,
        ]
      : [
          {
            "@type": "Organization",
            "@id": `${origin}/#organization`,
            name: "Store254",
            alternateName: ["Store254.co.ke", "Store 254"],
            url: `${origin}/`,
            description,
            logo: {
              "@type": "ImageObject",
              url: ogImage,
            },
            image: ogImage,
            email: "support@store254.co.ke",
            areaServed: {
              "@type": "Country",
              name: "Kenya",
            },
            founder: {
              "@type": "Person",
              "@id": `${origin}/about#founder`,
              name: "Kelvin Kamau",
              jobTitle: "Software Developer, Owner & CEO",
              email: "support@store254.co.ke",
              url: `${origin}/about`,
            },
            parentOrganization: {
              "@type": "Organization",
              name: "Kayzen Labs Software Company Limited",
            },
          },
          {
            "@type": "WebSite",
            "@id": `${origin}/#website`,
            name: "Store254",
            alternateName: ["Store254.co.ke", "Store 254"],
            url: `${origin}/`,
            description,
            inLanguage: "en-KE",
            publisher: { "@id": `${origin}/#organization` },
            potentialAction: {
              "@type": "SearchAction",
              target: {
                "@type": "EntryPoint",
                urlTemplate: `${origin}/?q={search_term_string}`,
              },
              "query-input": "required name=search_term_string",
            },
          },
          {
            "@type": "WebPage",
            "@id": `${origin}/#webpage`,
            url: `${origin}/`,
            name: title,
            description,
            inLanguage: "en-KE",
            isPartOf: { "@id": `${origin}/#website` },
            about: { "@id": `${origin}/#organization` },
            primaryImageOfPage: ogImage,
          },
          ...itemListNode,
        ],
  };

  const headTagsHtml = [
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">`,
    `<meta name="robots" content="${escapeHtml(robots)}">`,
    ...(!isPreview ? [`<meta name="msvalidate.01" content="${escapeHtml(BING_SITE_AUTH_TOKEN)}">`] : []),
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Store254">`,
    `<meta property="og:locale" content="en_KE">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">`,
    `<meta property="og:image" content="${escapeHtml(ogImage)}">`,
    `<meta property="og:image:alt" content="Store254 — Kenyan Online Stores & M-Pesa Storefronts">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(description)}">`,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}">`,
    `<script type="application/ld+json">${safeJsonLd(graph)}</script>`,
  ].join("");

  const featuredCardsHtml = indexableStores
    .slice(0, 50)
    .map((s) => buildStoreDirectoryCardHtml(s, origin))
    .join("");

  const categoryHubLinks = DIRECTORY_CATEGORIES.map((cat) => {
    const count = indexableStores.filter(
      (s) => String(s.businessType || "GENERAL").toUpperCase() === cat.enumType
    ).length;
    if (count === 0) return "";
    return `<a href="/directory/${cat.slug}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200 transition-colors no-underline">${escapeHtml(cat.label)} (${count})</a>`;
  })
    .filter(Boolean)
    .join("");

  const directoryFooterHtml =
    indexableStores.length > 0
      ? `<nav aria-label="Store254 Marketplace Directory" class="col-span-full mt-4 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <a href="/directory" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors no-underline">All Verified Stores (${indexableStores.length})</a>
            ${categoryHubLinks}
          </div>
          ${
            indexableStores.length > 50
              ? `<a href="/directory?page=2" class="text-xs font-semibold text-emerald-700 hover:underline no-underline">Next Page &rarr;</a>`
              : ""
          }
        </nav>`
      : "";

  const ssrStoresHtml = `${featuredCardsHtml}${directoryFooterHtml}`;

  const topStoreTextLinks = indexableStores
    .slice(0, 12)
    .map((s) => {
      const href = `${resolveStoreOriginForPlatform(s)}/`;
      return `<a href="${escapeHtml(href)}" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-200 transition-colors no-underline">${escapeHtml(s.name)}</a>`;
    })
    .join("");

  const ssrHomeHubsHtml = [
    `<div class="flex flex-wrap items-center justify-between gap-2">`,
    `  <p class="m-0 font-bold text-slate-800">Explore Store254 Kenya</p>`,
    `  <div class="flex flex-wrap items-center gap-2">`,
    `    <a href="/stores" class="px-3 py-1 rounded-full font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 no-underline">Browse Active Stores${indexableStores.length > 0 ? ` (${indexableStores.length})` : ""}</a>`,
    `    <a href="/directory" class="px-3 py-1 rounded-full font-semibold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 no-underline">Business Directory</a>`,
    `    <a href="/about" class="px-3 py-1 rounded-full font-semibold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 no-underline">Why Store254</a>`,
    `  </div>`,
    `</div>`,
    categoryHubLinks ? `<div class="flex flex-wrap items-center gap-1.5">${categoryHubLinks}</div>` : "",
    topStoreTextLinks ? `<div class="flex flex-wrap items-center gap-1.5"><span class="text-[11px] font-bold text-slate-500 mr-1">Featured shops:</span>${topStoreTextLinks}</div>` : "",
  ]
    .filter(Boolean)
    .join("");

  return {
    title,
    description,
    canonicalUrl,
    robots,
    headTagsHtml,
    ssrStoresHtml,
    ssrHomeHubsHtml,
  };
}

export function buildPlatformDirectoryHtml(
  stores: PlatformStoreSeo[],
  options: { categorySlug?: string; page?: number; isPreview?: boolean } = {}
): {
  status: number;
  html: string;
  robots: string;
} {
  const indexableStores = filterIndexableStores(stores);
  const rawSlug = String(options.categorySlug || "").toLowerCase().trim();
  const matchedCategory = rawSlug ? DIRECTORY_CATEGORIES.find((c) => c.slug === rawSlug) || null : null;

  if (rawSlug && !matchedCategory) {
    return {
      status: 404,
      robots: "noindex, nofollow",
      html: `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>Directory Category Not Found | Store254</title></head><body style="font-family:system-ui,sans-serif;padding:2rem;text-align:center;"><h1>Directory Category Not Found</h1><p><a href="https://${PRIMARY_DOMAIN}/directory">Browse All Store254 Stores</a></p></body></html>`,
    };
  }

  const filtered = matchedCategory
    ? indexableStores.filter((s) => String(s.businessType || "GENERAL").toUpperCase() === matchedCategory.enumType)
    : indexableStores;

  const totalPages = Math.max(1, Math.ceil(filtered.length / DIRECTORY_PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, Math.floor(Number(options.page) || 1)), totalPages);
  const start = (currentPage - 1) * DIRECTORY_PAGE_SIZE;
  const pageStores = filtered.slice(start, start + DIRECTORY_PAGE_SIZE);

  const origin = `https://${PRIMARY_DOMAIN}`;
  const basePath = matchedCategory ? `/directory/${matchedCategory.slug}` : "/directory";
  const canonicalUrl = currentPage > 1 ? `${origin}${basePath}?page=${currentPage}` : `${origin}${basePath}`;
  const prevUrl =
    currentPage > 1
      ? currentPage === 2
        ? `${origin}${basePath}`
        : `${origin}${basePath}?page=${currentPage - 1}`
      : null;
  const nextUrl = currentPage < totalPages ? `${origin}${basePath}?page=${currentPage + 1}` : null;

  const robots = options.isPreview
    ? "noindex, nofollow"
    : "index, follow, max-image-preview:large, max-snippet:-1";

  const categoryTitle = matchedCategory ? `${matchedCategory.label} Online Stores` : "Kenyan Online Stores Directory";
  const pageSuffix = currentPage > 1 ? ` — Page ${currentPage}` : "";
  const title = `${categoryTitle}${pageSuffix} | Store254`;
  const description = truncateSeoText(
    `Browse ${filtered.length} verified ${matchedCategory ? `${matchedCategory.label.toLowerCase()} ` : ""}Kenyan businesses selling on Store254 with M-Pesa checkout.`
  );

  const ogImage = `${origin}/assets/store254Logo.webp`;
  const breadcrumbs = [
    { "@type": "ListItem", position: 1, name: "Store254", item: `${origin}/` },
    { "@type": "ListItem", position: 2, name: "Directory", item: `${origin}/directory` },
    ...(matchedCategory
      ? [{ "@type": "ListItem", position: 3, name: matchedCategory.label, item: `${origin}/directory/${matchedCategory.slug}` }]
      : []),
  ];

  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${canonicalUrl}#page`,
        url: canonicalUrl,
        name: title,
        description,
        inLanguage: "en-KE",
        isPartOf: { "@id": `${origin}/#website` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: breadcrumbs,
      },
      {
        "@type": "ItemList",
        name: categoryTitle,
        numberOfItems: pageStores.length,
        itemListElement: pageStores.map((store, idx) => ({
          "@type": "ListItem",
          position: start + idx + 1,
          url: `${resolveStoreOriginForPlatform(store)}/`,
          name: store.name,
        })),
      },
    ],
  };

  const tabsHtml = [
    `<a href="/directory" style="padding:8px 14px;border-radius:999px;font-size:13px;font-weight:700;text-decoration:none;${!matchedCategory ? "background:#059669;color:#fff;" : "background:#f1f5f9;color:#334155;"}">All Stores (${indexableStores.length})</a>`,
    ...DIRECTORY_CATEGORIES.map((cat) => {
      const count = indexableStores.filter(
        (s) => String(s.businessType || "GENERAL").toUpperCase() === cat.enumType
      ).length;
      const isActive = matchedCategory?.slug === cat.slug;
      return `<a href="/directory/${cat.slug}" style="padding:8px 14px;border-radius:999px;font-size:13px;font-weight:600;text-decoration:none;${isActive ? "background:#059669;color:#fff;" : "background:#f1f5f9;color:#334155;"}">${escapeHtml(cat.label)} (${count})</a>`;
    }),
  ].join("");

  const cardsHtml =
    pageStores.length > 0
      ? pageStores
          .map((s) => {
            const settings = parseSettings(s.settings);
            const href = `${resolveStoreOriginForPlatform(s)}/`;
            const desc = escapeHtml(
              truncateSeoText(settings.description || settings.tagline || "Verified Kenyan business on Store254", 120)
            );
            const catLabel = escapeHtml((s.businessType || "Store").replace(/_/g, " "));
            return `<article style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
              <div>
                <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#059669;margin-bottom:4px;">${catLabel}</div>
                <h2 style="margin:0;font-size:16px;font-weight:700;color:#0f172a;"><a href="${escapeHtml(href)}" style="color:inherit;text-decoration:none;">${escapeHtml(s.name)}</a></h2>
                <div style="font-size:12px;color:#64748b;font-family:monospace;margin-top:2px;">${escapeHtml(s.subdomain)}.${PRIMARY_DOMAIN}</div>
                <p style="margin:8px 0 0;font-size:13px;color:#475569;line-height:1.45;">${desc}</p>
              </div>
              <a href="${escapeHtml(href)}" style="font-size:13px;font-weight:700;color:#059669;text-decoration:none;">Visit Store &rarr;</a>
            </article>`;
          })
          .join("")
      : `<p style="color:#64748b;">No stores with published items listed in this category yet.</p>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  ${prevUrl ? `<link rel="prev" href="${escapeHtml(prevUrl)}">` : ""}
  ${nextUrl ? `<link rel="next" href="${escapeHtml(nextUrl)}">` : ""}
  <meta name="robots" content="${escapeHtml(robots)}">
  ${buildSearchEngineAndIconTags({
    origin,
    includeBingMeta: !options.isPreview,
    includeIcons: true,
    includeOpenSearch: true,
    openSearchTitle: "Store254",
  })}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Store254">
  <meta property="og:locale" content="en_KE">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${escapeHtml(ogImage)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(ogImage)}">
  <script type="application/ld+json">${safeJsonLd(graph)}</script>
</head>
<body style="margin:0;background:#f8fafc;color:#0f172a;font-family:system-ui,-apple-system,sans-serif;">
  <header style="background:#fff;border-bottom:1px solid #e2e8f0;padding:14px 20px;">
    <div style="max-width:1180px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
      <a href="/" style="font-weight:800;font-size:18px;color:#059669;text-decoration:none;">Store254</a>
      <nav aria-label="Primary" style="display:flex;align-items:center;gap:16px;font-size:13px;font-weight:600;">
        <a href="/stores" style="color:#334155;text-decoration:none;">Active Storefronts</a>
        <a href="/about" style="color:#334155;text-decoration:none;">Why Store254</a>
        <a href="/" style="color:#059669;text-decoration:none;">Search Products &rarr;</a>
      </nav>
    </div>
  </header>
  <main style="max-width:1180px;margin:0 auto;padding:28px 20px;">
    <h1 style="margin:0 0 8px;font-size:28px;font-weight:800;">${escapeHtml(categoryTitle)}</h1>
    <p style="margin:0 0 20px;color:#475569;font-size:15px;">${escapeHtml(description)}</p>
    <nav aria-label="Directory categories" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:24px;">${tabsHtml}</nav>
    <section style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px;">${cardsHtml}</section>
    <nav aria-label="Pagination" style="display:flex;align-items:center;justify-content:space-between;margin-top:28px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:14px;">
      <span>Page ${currentPage} of ${totalPages} (${filtered.length} stores)</span>
      <div style="display:flex;gap:16px;">
        ${prevUrl ? `<a href="${escapeHtml(prevUrl)}" style="color:#059669;font-weight:700;text-decoration:none;">&larr; Previous</a>` : ""}
        ${nextUrl ? `<a href="${escapeHtml(nextUrl)}" style="color:#059669;font-weight:700;text-decoration:none;">Next &rarr;</a>` : ""}
      </div>
    </nav>
  </main>
</body>
</html>`;

  return { status: 200, html, robots };
}

type SupportSection = { id: string; title: string; body: string };
type SupportDocument = {
  path: "/about" | "/help" | "/terms" | "/privacy";
  title: string; heading: string; description: string; intro: string;
  sections: SupportSection[]; updated?: string; isPreview: boolean;
};

function renderSupportDocument(page: SupportDocument): {status:number;html:string;robots:string} {
  const origin = `https://${PRIMARY_DOMAIN}`;
  const canonicalUrl = origin + page.path;
  const robots = page.isPreview ? "noindex, nofollow" : "index, follow, max-image-preview:large, max-snippet:-1";
  const links = [
    ["/", "Compare prices"], ["/about", "Why Store254"], ["/help", "Help"],
    ["/terms", "Terms"], ["/privacy", "Privacy"],
  ];
  const nav = links.map(([url,label]) => `<a href="${url}"${page.path===url?' aria-current="page"':''}>${label}</a>`).join("");
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {"@type":page.path==="/about"?"AboutPage":"WebPage","@id":canonicalUrl+"#webpage",url:canonicalUrl,name:page.title,description:page.description,inLanguage:"en-KE",isPartOf:{"@id":origin+"/#website"},about:{"@id":origin+"/#organization"}},
      {"@type":"Organization","@id":origin+"/#organization",name:"Store254",legalName:"Kayzen Labs Software Company Limited",url:origin+"/",contactPoint:{"@type":"ContactPoint",contactType:"customer support",email:"support@store254.co.ke"}},
      {"@type":"BreadcrumbList",itemListElement:[{"@type":"ListItem",position:1,name:"Store254",item:origin+"/"},{"@type":"ListItem",position:2,name:page.heading,item:canonicalUrl}]}
    ]
  };
  const content = page.sections.map(section=>`<section class="support-section" id="${section.id}"><h2>${escapeHtml(section.title)}</h2>${section.body}</section>`).join("");
  const toc = page.sections.map(section=>`<li><a href="#${section.id}">${escapeHtml(section.title)}</a></li>`).join("");
  const html = `<!doctype html>
<html lang="en-KE">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#087a46">
<title>${escapeHtml(page.title)}</title>
<meta name="description" content="${escapeHtml(page.description)}">
<meta name="robots" content="${robots}">
<link rel="canonical" href="${canonicalUrl}">
${buildSearchEngineAndIconTags({origin,includeBingMeta:!page.isPreview,includeIcons:true,includeOpenSearch:true,openSearchTitle:"Store254"})}
<meta property="og:type" content="website"><meta property="og:site_name" content="Store254"><meta property="og:locale" content="en_KE">
<meta property="og:title" content="${escapeHtml(page.title)}"><meta property="og:description" content="${escapeHtml(page.description)}"><meta property="og:url" content="${canonicalUrl}">
<meta property="og:image" content="${origin}/assets/store254Logo.webp">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escapeHtml(page.title)}"><meta name="twitter:description" content="${escapeHtml(page.description)}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&amp;display=swap">
<link rel="stylesheet" href="/styles/support-pages.css?v=20261226">
<script type="application/ld+json">${safeJsonLd(graph)}</script>
</head>
<body>
<a class="skip-link" href="#page-content">Skip to content</a>
<header class="support-header"><div class="support-wrap support-nav">
<a href="/" aria-label="Store254 home"><img class="support-logo" src="/assets/store254Logo.webp" alt="Store254"></a>
<nav aria-label="Main navigation">${nav}</nav><a class="support-button" href="/#seller">Add an offer</a>
</div></header>
<main class="support-wrap" id="page-content">
<nav class="support-breadcrumb" aria-label="Breadcrumb"><a href="/">Store254</a><span aria-hidden="true">/</span><span>${escapeHtml(page.heading)}</span></nav>
<header class="support-intro"><h1>${escapeHtml(page.heading)}</h1><p>${escapeHtml(page.intro)}</p>${page.updated?`<p class="support-date">Last updated: ${escapeHtml(page.updated)}</p>`:""}</header>
<div class="support-layout">
<aside class="support-toc" aria-label="On this page"><strong>On this page</strong><ul>${toc}</ul></aside>
<div class="support-content">${content}</div>
</div>
</main>
<footer class="support-footer"><div class="support-wrap"><span>Store254 · Kayzen Labs Software Company Limited · Nairobi, Kenya</span><nav aria-label="Footer navigation">${nav}<a href="/#report">Report copyright</a><a href="mailto:support@store254.co.ke">Contact us</a></nav><p>Photo credits: Open Icecat. Database Right data-sheet 2026 Icecat. All rights reserved. Supplied as is, without warranty. <a href="https://iceclog.com/open-content-license/">License</a> · <a href="https://iceclog.com/open-icecat-fair-use-policy/">Fair use</a></p></div></footer>
</body></html>`;
  return {status:200,html,robots};
}

export function buildPlatformAboutHtml(isPreview = false) {
  return renderSupportDocument({
    path:"/about",title:"Why Store254 | Compare prices in Kenya",heading:"Why Store254",
    description:"Compare Kenyan sellers for the same product, check prices and locations, and buy directly. Learn what makes Store254 useful for buyers and sellers.",
    intro:"A better deal starts with knowing your options. Store254 helps you compare the same product across Kenyan sellers before you buy.",
    isPreview,
    sections:[
      {id:"why",title:"Why compare with Store254?",body:`<ul class="support-features"><li><strong>Find a better deal.</strong> See what different sellers charge for the same model before you spend your money.</li><li><strong>Save time shopping.</strong> One product brings multiple seller offers together, so you can compare without searching shop by shop.</li><li><strong>Find sellers near you.</strong> Search by county, town, ward or shopping centre, or compare offers nationwide.</li><li><strong>Compare more than price.</strong> Consider location, condition and delivery information where available, not just the cheapest offer.</li><li><strong>See where prices come from.</strong> Follow seller listing links, see advertised discounts and distinguish unverified estimates from confirmed matches.</li><li><strong>Buy directly, safely.</strong> Confirm stock, warranty and final cost with the seller. Store254 is a price comparison service, not a seller. Never pay a seller in advance. <a href="/help#buying">Buying safely</a>.</li></ul><div class="support-actions"><a class="support-button" href="/#catalog">Compare products</a><a href="/help">How to use Store254</a></div>`},
      {id:"how-it-works",title:"How it works",body:`<ol class="support-steps"><li><strong>Find the exact model.</strong> Search by brand, model or product name.</li><li><strong>Compare offers.</strong> Check seller prices, location, condition and available contact details.</li><li><strong>Confirm and buy.</strong> Agree on the final price, delivery and warranty with the seller.</li></ol>`},
      {id:"sellers",title:"For Kenyan sellers",body:`<p>Compete on price, availability, location and service. There is no need to create a separate storefront.</p><ul><li>Find the existing product and submit your offer for review.</li><li>If the model is missing, request it with the correct model code and seller details.</li><li>Keep your information accurate so customers can find and contact you.</li></ul><div class="support-actions"><a class="support-button" href="/#seller">Add an offer</a><a href="/help#seller-guide">Seller guide</a></div>`},
      {id:"transparency",title:"Transparency comes first",body:`<p>We catalogue exact models wherever possible, display the source of offers, and check supported seller links regularly. A listed price is not a guarantee of today's stock or final cost. Unverified classified ads are marked separately from exact-model price comparisons.</p><p>See our <a href="/terms#price-accuracy">price and accuracy policy</a> or <a href="/#report">report a copyright concern</a>.</p>`},
      {id:"about",title:"Who operates Store254?",body:`<p>Store254 is operated by Kayzen Labs Software Company Limited, based in Nairobi, Kenya. Our aim is to make product discovery and price comparison easier for Kenyan shoppers and give sellers a fair place to present their offers.</p><p>Questions or corrections? <a href="mailto:support@store254.co.ke">support@store254.co.ke</a></p>`}
    ]
  });
}

export function buildPlatformHelpHtml(isPreview = false) {
  return renderSupportDocument({
    path:"/help",title:"Help & FAQs | Store254",heading:"Help & FAQs",
    description:"Learn how to search, compare prices, submit seller offers, understand product photos and report issues on Store254.",
    intro:"Find answers about comparing products, contacting sellers, listing offers and reporting problems.",
    isPreview,
    sections:[
      {id:"find-products",title:"Finding products",body:`<h3>How do I find an exact model?</h3><p>Search by brand or model number. Select a category if you want to narrow the results. Check the model suffix, size, colour or storage before comparing offers.</p><h3>Can I search nearby?</h3><p>Enter your county, town, ward or shopping centre, or choose your current location if you grant permission. You can also browse all Kenya.</p><h3>Why do some products have no price?</h3><p>A product can be listed before we find a current eligible seller offer. Check again later or submit an offer if you sell it.</p>`},
      {id:"price-and-stock",title:"Prices and availability",body:`<h3>Are the prices guaranteed?</h3><p>No. Prices and stock can change. Where we can verify a seller's direct link, we show the last successful price check. Other prices may be manually sourced or submitted. Confirm current stock, condition and total cost directly with the seller.</p><h3>What does the crossed-out price mean?</h3><p>When supported by the seller's listing, we display its stated previous or original price alongside the current advertised price. It is not a guarantee of a market-wide discount.</p><h3>What does unverified match mean?</h3><p>Some classified ads, including Jiji, may be close estimates rather than an exact model. They do not set the confirmed lowest listed price. Read the <a href="/terms#jiji-listings">classified listing policy</a>.</p>`},
      {id:"buying",title:"Buying safely",body:`<p>Store254 is a price comparison service, not a seller. We do not collect purchase payments. <strong>Never pay a seller in advance.</strong></p><ul><li>Verify the seller, confirm the exact model and condition and inspect the item before paying.</li><li>Check stock, delivery charges, warranty and return terms.</li><li>Pay only upon receiving the product. For online marketplaces, choose payment on delivery through their official checkout where available. Never send money outside the marketplace or to an unverified payment destination.</li><li>Never share an M-Pesa PIN or one-time code.</li></ul><p>For an order, refund or warranty claim, contact the seller first. If a seller listing is misleading, email us the product link and details.</p>`},
      {id:"seller-guide",title:"Submitting seller offers",body:`<ol class="support-steps"><li>Open <a href="/#seller">Add an offer</a> and find the exact existing model.</li><li>Enter your shop name, accurate price, location, contact information and/or product link.</li><li>Submit for review. If the product is missing, request it instead of creating a duplicate.</li></ol><p>Your contact email is used for the review process and is not shown as a public seller email. Published seller contact information can be seen by buyers.</p>`},
      {id:"photos",title:"Product images and reports",body:`<p>Images help identify products and may be sourced from manufacturers or licensed catalogues. They may be representative; confirm the exact variant and what's included with the seller. Rights holders can report an image using our <a href="/#report">copyright report form</a>.</p><p>For incorrect products, prices or links, email <a href="mailto:support@store254.co.ke">support@store254.co.ke</a> with the relevant page URL and evidence.</p>`},
      {id:"contact",title:"Contact Store254",body:`<p>For technical issues, catalogue corrections, seller questions or privacy requests, email <a href="mailto:support@store254.co.ke">support@store254.co.ke</a>. Include the relevant link and a short description. Do not send passwords, payment PINs or unnecessary personal data.</p><div class="support-actions"><a class="support-button" href="/">Browse products</a><a href="/privacy">Privacy policy</a></div>`}
    ]
  });
}

export function buildPlatformTermsHtml(isPreview = false) {
  return renderSupportDocument({
    path:"/terms",title:"Terms & Conditions | Store254",heading:"Terms & Conditions",
    description:"Store254 terms for price comparisons, seller offers, image rights, direct buyer-seller transactions and reporting concerns.",
    intro:"These terms explain how Store254 operates, what buyers and sellers are responsible for, and how we handle listings and reports.",
    updated:"28 December 2026",isPreview,
    sections:[
      {id:"platform",title:"1. Our role",body:`<p>Store254.co.ke is a product catalogue and price comparison service operated by Kayzen Labs Software Company Limited in Nairobi, Kenya. We help users discover products and compare offers from independent sellers.</p><ul><li>Store254 is not the seller, manufacturer, delivery provider or payment intermediary for independent seller offers.</li><li>Buyers and sellers agree on purchases, payments and delivery directly. Store254 does not operate a checkout or collect purchase funds.</li><li>These terms apply to use of the catalogue, product comparisons, reviews, submitted offers, product requests and reports.</li></ul>`},
      {id:"price-accuracy",title:"2. Prices, availability and product information",body:`<ul><li>Prices are listed in KES and may come from sellers, researched product pages or automated checks of supported sources. A successful check applies to the time shown; not every offer is checked automatically.</li><li>Confirm the exact model, price including any applicable taxes, stock, delivery charges, condition and warranty with the seller before buying.</li><li>Where available, we show advertised original and current prices from the same seller. They may change, and we do not guarantee the lowest possible market price.</li><li>Where verification fails, the last known price may remain visible with its check status. Offers identified as out of stock are excluded from the confirmed lowest price.</li></ul><h3 id="jiji-listings">Classified ads and Jiji listings</h3><p>Jiji listings may be close estimates, not confirmed exact-model matches. They are marked unverified and do not determine the confirmed lowest listed price. Check the model, condition, price and stock with the advertiser.</p>`},
      {id:"sellers",title:"3. Seller responsibilities",body:`<ul><li>Submit an offer for the exact existing product or request a missing model for review. Do not add duplicate or misleading listings.</li><li>Provide accurate, lawful descriptions, prices, stock, shop locations and contact information. Only provide contact details you are authorised to publish.</li><li>Sellers are responsible for product authenticity, safety, applicable permits and taxes, payment instructions, delivery, warranties, returns and refunds, and complying with Kenyan consumer protection and sale of goods laws.</li><li>Store254 may review, correct, decline or remove inaccurate, duplicate, unsafe or unlawful offers, or restrict misuse of the service. Approval is not an endorsement or a guarantee of a seller.</li></ul>`},
      {id:"payments",title:"4. Direct purchases and disputes",body:`<p>All current purchases are arranged outside Store254. <strong>Never pay a seller in advance.</strong> Verify the seller and payment destination, check the total amount, inspect the item and pay only upon receiving it. For online marketplaces, choose payment on delivery through their official checkout where available. Store254 does not hold buyer funds or provide escrow. See our <a href="/help#buying">safe buying advice</a>.</p><p>Orders, delivery, cancellations, returns and refunds are matters between buyer and seller, subject to applicable law. If a historic transaction was made through the retired storefront service, any applicable rights and obligations remain unaffected.</p><p>Report a misleading listing to <a href="mailto:support@store254.co.ke">support@store254.co.ke</a> with its URL. For payment fraud, contact your payment provider and relevant authorities.</p>`},
      {id:"copyright",title:"5. Image rights and copyright reports",body:`<p>We respect rights under the Kenya Copyright Act and other applicable intellectual property laws. Product photos, logos and trademarks remain the property of their respective rights holders. Licensed or permission-based catalogue images are used to identify products; their presence does not imply a commercial endorsement.</p><ul><li>Only submit images or material you own or have permission or another lawful basis to use. Do not misrepresent the source or ownership of content.</li><li>Rights holders or authorised representatives can submit a good-faith report via the <a href="/#report">copyright report form</a> or email <a href="mailto:support@store254.co.ke">support@store254.co.ke</a>. Include your contact details, original work or proof of authority, reported image and product URLs, and the reason for the claim.</li><li>We review reports and may restrict access to reported material, notify the relevant contributor and act on valid notices and counter-notices in accordance with applicable law.</li><li>Open Icecat credits and terms are linked in the site footer.</li></ul>`},
      {id:"acceptable-use",title:"6. Acceptable use",body:`<p>Do not use Store254 to post counterfeit, stolen, unlawful or prohibited goods, impersonate sellers, submit fraudulent listings, harass others, publish unauthorised personal data, distribute malware or abuse the platform. Do not bypass access controls, interfere with service availability or use automated access without authorisation.</p><p>Product reviews should describe your genuine experience with the specific model. Do not post fabricated reviews, duplicate ratings, private information or unrelated seller disputes. Reviews are moderated; Store254 does not verify purchases made independently of the site. Approved ratings may be displayed and included in the product average. Report abusive or misleading reviews to support@store254.co.ke.</p><p>Protect any account credentials you use to access the platform. We may restrict abuse and cooperate with lawful requests from authorities.</p>`},
      {id:"liability",title:"7. Service availability and liability",body:`<p>We aim to keep information useful and accurate, but third-party prices, stock, links and product details can change or contain errors. Store254 is provided as available, and we cannot guarantee uninterrupted service or seller performance.</p><p>To the extent permitted by law, Store254 is not responsible for losses caused by independent sellers, external websites, or payments and arrangements made directly with those sellers. Where permitted by law, our total liability for claims arising from free use of the comparison service is limited to KES 5,000. Nothing in these terms excludes or limits liability or consumer rights that cannot lawfully be excluded or limited.</p><p>To the extent permitted by law, users and sellers agree to indemnify Store254 against third-party claims arising from their unlawful submissions or misuse of the service.</p>`},
      {id:"privacy-contact",title:"8. Privacy, governing law and contact",body:`<p>Our <a href="/privacy">privacy policy</a> explains how we use personal data. These terms are governed by the laws of Kenya, without limiting any rights or remedies available under applicable law.</p><p>For questions or complaints about Store254, contact <a href="mailto:support@store254.co.ke">support@store254.co.ke</a>. We will identify material updates to these terms on this page.</p>`}
    ]
  });
}

export function buildPlatformPrivacyHtml(isPreview = false) {
  return renderSupportDocument({
    path:"/privacy",title:"Privacy Policy | Store254",heading:"Privacy Policy",
    description:"How Store254 collects, uses and protects buyer location, seller submission and report information, and how to exercise your data rights.",
    intro:"This policy describes how Store254 handles personal information when you browse, submit a seller offer, request a product, leave a review or contact us.",
    updated:"28 December 2026",isPreview,
    sections:[
      {id:"controller",title:"1. Who is responsible for your data?",body:`<p>Store254 is operated by Kayzen Labs Software Company Limited (Nairobi, Kenya). We handle personal data for our comparison service under the Kenya Data Protection Act, 2019. Independent sellers are responsible for personal information they collect when you contact or purchase from them.</p>`},
      {id:"information",title:"2. Information we collect",body:`<ul><li><strong>Browsing and location:</strong> Searches, selected county or centre, and technical request details such as IP address may be processed to show relevant results and protect the service.</li><li><strong>Optional location permission:</strong> If you use the location button, your browser asks for permission and sends rounded coordinates to find a nearby centre. A manual location search is also available.</li><li><strong>Seller offers and product requests:</strong> Product and price details, shop name, phone, location, product URL and an email for review. Public seller information can be displayed to buyers; the review email is not published as a seller contact.</li><li><strong>Product reviews:</strong> Display name, rating, review text, submission time and moderation status. Your email is processed to generate a private, product-specific duplicate-prevention identifier; the raw email is not stored with the review. If approved, your display name, rating and review are public. Do not include private information in the review text.</li><li><strong>Reports and support:</strong> Name, email, URLs, complaint details and correspondence needed to respond.</li><li><strong>Restricted administration and historical records:</strong> Authentication and audit information, and earlier account or transaction records where retained for legitimate or legal purposes. We do not collect new checkout payments or M-Pesa PINs.</li></ul>`},
      {id:"purpose",title:"3. How we use information",body:`<ul><li>Display relevant product and location results, process catalogue submissions, maintain accurate offers, and moderate product reviews.</li><li>Respond to inquiries, copyright notices and corrections, and protect the platform against fraud, spam and misuse.</li><li>Maintain security and comply with applicable legal and record-keeping duties.</li></ul><p>Depending on the purpose, we rely on necessary service processing, legitimate interests, legal obligations or consent where required. You can withdraw optional location permission in your browser settings.</p>`},
      {id:"storage",title:"4. Storage, cookies and service providers",body:`<p>We use browser storage to remember a selected location and product comparison selections, and cache site files so pages can load efficiently. Administrative sessions may use authentication cookies. You can clear site data or change browser permissions at any time.</p><p>Our hosting and data infrastructure includes Cloudflare. External seller websites, maps and third-party links have their own privacy practices. We may disclose information to service providers as necessary to operate the platform or to competent authorities where legally required. Where transfers outside Kenya are necessary, applicable data protection requirements and safeguards apply.</p>`},
      {id:"retention-security",title:"5. Security and retention",body:`<p>We use measures such as encrypted connections, access controls and review processes to protect information. No internet service can guarantee complete security. We retain personal data only as necessary for the purpose, security, dispute resolution and applicable legal obligations, and remove or anonymise it when no longer required.</p>`},
      {id:"rights",title:"6. Your rights and contact",body:`<p>Under the Kenya Data Protection Act, you can request information about the use of your data, access, correction or deletion of inaccurate data, object to processing, and exercise other applicable rights including erasure, restriction and portability where provided by law.</p><p>Contact <a href="mailto:support@store254.co.ke">support@store254.co.ke</a> with your request. We may need to verify your identity before acting. You can also lodge a complaint with the <a href="https://www.odpc.go.ke/file-a-complaint">Office of the Data Protection Commissioner</a>.</p><p>For updates to this policy, see the date at the top of this page.</p>`}
    ]
  });
}

function buildSsrCategoryLinksHtml(categories: SeoCategory[], activeSlug = ""): string {
  const roots = categories.filter((c) => !c.parentId);
  const allBtn = `<a href="/" data-action="select-category" data-category-slug="" class="category-pill ${
    activeSlug === "" ? "category-pill-active" : "category-pill-inactive"
  }"><span>All Items</span></a>`;
  const links = roots.map((cat) => {
    const active = cat.slug === activeSlug;
    return `<a href="/category/${encodeURIComponent(cat.slug)}" data-action="select-category" data-category-slug="${escapeHtml(cat.slug)}" class="category-pill ${
      active ? "category-pill-active" : "category-pill-inactive"
    }"><span>${escapeHtml(cat.name)}</span></a>`;
  });
  return [allBtn, ...links].join("");
}

function buildSsrFallbackArtworkUri(item: SeoItem, categoryName: string | undefined, tenant?: TenantSeo): string {
  try {
    // Load shared artwork classifier when bundled or available globally
    const classifier =
      (globalThis as unknown as { Store254ItemArtwork?: { buildDataUri: (i: unknown, c: unknown) => string } }).Store254ItemArtwork;
    if (classifier?.buildDataUri) {
      return classifier.buildDataUri(item, {
        categoryName,
        businessType: tenant?.businessType,
        storeName: tenant?.name,
      });
    }
  } catch {
    // Fallback cleanly below
  }
  const isService = item.itemType === "SERVICE";
  const accent = isService ? "#4f46e5" : "#059669";
  const bg = isService ? "#eef2ff" : "#ecfdf5";
  const strokeDark = isService ? "#312e81" : "#064e3b";
  const shape = isService
    ? `<rect x="24" y="28" width="72" height="64" rx="12" fill="#ffffff" stroke="${accent}" stroke-width="3"/><path d="M24 44h72" stroke="${accent}" stroke-width="3"/><path d="M44 66l10 10 22-22" fill="none" stroke="${accent}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path d="M60 20l34 18v44L60 100 26 82V38l34-18z" fill="${accent}" stroke="${strokeDark}" stroke-width="2.5"/><path d="M60 20l34 18-34 18-34-18 34-18z" fill="#34d399"/>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="${bg}"/>${shape}</svg>`)}`;
}

function buildSsrItemCardsHtml(
  origin: string,
  items: SeoItem[],
  currency: string,
  categories: SeoCategory[],
  tenant?: TenantSeo | null
): string {
  const catNameById = new Map<string, string>(categories.map((c) => [c.id, c.name]));
  const settings = parseSettings(tenant?.settings);
  return items.slice(0, 60).map((item) => {
    const isService = item.itemType === "SERVICE";
    const isPortfolio = isPortfolioItemSeo(item, tenant, settings);
    const href = `/item/${encodeURIComponent(item.slug)}`;
    const categoryLabel =
      (item.attributes && typeof item.attributes.brand === "string" && item.attributes.brand) ||
      (item.categoryId && catNameById.get(item.categoryId)) ||
      (isPortfolio ? "Project" : isService ? "Service" : "Featured");
    const primaryImg =
      (Array.isArray(item.images) && toAbsoluteUrl(item.images[0], origin)) ||
      buildSsrFallbackArtworkUri(item, categoryLabel, tenant || undefined);
    const desc = item.description ? `<p class="product-card-desc">${escapeHtml(truncateSeoText(item.description, 120))}</p>` : "";
    const priceBlockHtml = isPortfolio
      ? `<span class="product-card-price">Portfolio Project</span>`
      : `<span class="product-card-price">${escapeHtml(currency)} ${Number(item.basePrice).toLocaleString()}</span>`;
    return `
      <article class="product-card${isService ? " product-card--service" : ""}${isPortfolio ? " product-card--portfolio" : ""} flex flex-col group relative">
        <a href="${escapeHtml(href)}" class="product-card-media relative overflow-hidden flex items-center justify-center cursor-pointer no-underline">
          <img src="${escapeHtml(primaryImg)}" alt="${escapeHtml(item.title)}" loading="lazy" decoding="async" width="400" height="400" class="w-full h-full object-cover">
        </a>
        <div class="product-card-content flex-1 flex flex-col justify-between">
          <div>
            <div class="product-card-meta-row flex items-center justify-between gap-1.5 mb-1">
              <span class="product-tag-pill truncate">${escapeHtml(categoryLabel)}</span>
            </div>
            <h3 class="product-card-title"><a href="${escapeHtml(href)}" class="no-underline text-inherit hover:underline">${escapeHtml(item.title)}</a></h3>
            ${desc}
          </div>
          <div class="product-card-footer pt-2.5 mt-auto">
            <div class="product-price-block flex items-baseline flex-wrap gap-1.5 mb-2.5">
              ${priceBlockHtml}
            </div>
          </div>
        </div>
      </article>
    `;
  }).join("");
}

function buildSsrItemDetailHtml(
  origin: string,
  tenant: TenantSeo,
  item: SeoItem,
  category: SeoCategory | null
): string {
  const currency = tenant.currency || "KES";
  const settings = parseSettings(tenant.settings);
  const isService = item.itemType === "SERVICE";
  const isPortfolio = isPortfolioItemSeo(item, tenant, settings);
  const projectUrl =
    typeof item.metadata?.projectUrl === "string" && /^https?:\/\//i.test(item.metadata.projectUrl.trim())
      ? item.metadata.projectUrl.trim()
      : "";
  const primaryImg =
    (Array.isArray(item.images) && toAbsoluteUrl(item.images[0], origin)) ||
    buildSsrFallbackArtworkUri(item, category?.name, tenant);
  const attrs = item.attributes && typeof item.attributes === "object" ? Object.entries(item.attributes).filter(([, v]) => v !== null && v !== undefined && String(v).trim()) : [];
  const hasCompare = !isPortfolio && item.compareAtPrice && Number(item.compareAtPrice) > Number(item.basePrice);
  const priceDisplayHtml = isPortfolio
    ? `<strong class="text-xl font-black text-indigo-700">Portfolio Project</strong>`
    : `<strong class="text-xl font-black text-emerald-700">${escapeHtml(currency)} ${Number(item.basePrice).toLocaleString()}</strong>
       ${hasCompare ? `<span class="text-sm text-slate-400 line-through">${escapeHtml(currency)} ${Number(item.compareAtPrice).toLocaleString()}</span>` : ""}`;
  const fallbackDesc = isPortfolio
    ? `${item.title} — Portfolio project showcased by ${tenant.name}.`
    : `${item.title} available directly from ${tenant.name} with instant M-Pesa checkout.`;

  return `
    <section id="ssr-item-detail" class="ssr-item-detail mb-6 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
      <nav aria-label="Breadcrumb" class="text-xs text-slate-500 mb-3 flex flex-wrap items-center gap-1.5">
        <a href="/" class="text-emerald-700 font-semibold hover:underline">${escapeHtml(tenant.name)}</a>
        <span>/</span>
        ${category ? `<a href="/category/${encodeURIComponent(category.slug)}" class="text-emerald-700 font-semibold hover:underline">${escapeHtml(category.name)}</a><span>/</span>` : ""}
        <span class="text-slate-700 font-semibold">${escapeHtml(item.title)}</span>
      </nav>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        <div class="rounded-xl overflow-hidden bg-slate-100 border border-slate-100">
          <img src="${escapeHtml(primaryImg)}" alt="${escapeHtml(item.title)}" class="w-full h-auto object-cover" width="600" height="600">
        </div>
        <div>
          <span class="inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 mb-2">${isPortfolio ? "Portfolio Project" : isService ? "Service" : "Product"} · ${escapeHtml(tenant.name)}</span>
          <h1 class="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-2">${escapeHtml(item.title)}</h1>
          <div class="flex items-baseline gap-2.5 mb-3">
            ${priceDisplayHtml}
          </div>
          <p class="text-sm text-slate-600 leading-relaxed mb-4">${escapeHtml(item.description || fallbackDesc)}</p>
          ${projectUrl ? `<div class="mb-4"><a href="${escapeHtml(projectUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold no-underline">Visit Live Project</a></div>` : ""}
          ${attrs.length > 0 ? `<dl class="grid grid-cols-2 gap-2 mb-4">${attrs.slice(0, 6).map(([k, v]) => `<div class="bg-slate-50 p-2 rounded-lg border border-slate-100"><dt class="text-[10px] text-slate-500 font-semibold uppercase">${escapeHtml(k.replace(/_/g, " "))}</dt><dd class="text-xs font-bold text-slate-800">${escapeHtml(v)}</dd></div>`).join("")}</dl>` : ""}
          <a href="/" class="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline">&larr; Browse all ${escapeHtml(tenant.name)} ${isPortfolio ? "projects" : "products &amp; services"}</a>
        </div>
      </div>
    </section>
  `;
}

export function buildStorefrontSeoData(options: {
  origin: string;
  route: StorefrontRoute;
  payload: SeoStorefrontPayload;
  itemDetail?: SeoItemDetailPayload | null;
  isPreview: boolean;
}): {
  status: number;
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  headTagsHtml: string;
  ssrStoreAddress: string;
  ssrStoreName: string;
  ssrStoreTagline: string;
  ssrStoreDesc: string;
  ssrCategoryHtml: string;
  ssrItemsHtml: string;
  ssrItemDetailHtml: string;
  downgradeBannerHeading: boolean;
} {
  const { origin, route, payload, itemDetail, isPreview } = options;
  const { tenant, categories = [], items = [] } = payload;
  const settings = parseSettings(tenant.settings);
  const currency = tenant.currency || "KES";
  const isPortfolioStore = Boolean(
    settings?.portfolioMode || String(tenant.businessType || "").toUpperCase() === "PORTFOLIO"
  );
  const subdomainLabel = `${tenant.subdomain}.${PRIMARY_DOMAIN}`;
  const rawTagline = typeof settings.tagline === "string" ? settings.tagline.trim() : "";
  const rawDescription = typeof settings.description === "string" ? settings.description.trim() : "";
  const isDuplicateTaglineDesc =
    Boolean(rawTagline) && rawDescription.toLowerCase() === rawTagline.toLowerCase();
  const defaultStoreDesc =
    (rawDescription && !isDuplicateTaglineDesc ? rawDescription : "") ||
    (isPortfolioStore
      ? `Explore portfolio projects and creative work from ${tenant.name} (${subdomainLabel}).`
      : `Shop verified products and services directly from ${tenant.name} (${subdomainLabel}) with instant M-Pesa checkout.`);
  const storeLogoUrl = toAbsoluteUrl(settings.logoUrl, origin);
  const storeBannerUrl = toAbsoluteUrl(settings.bannerUrl || settings.heroBannerUrl, origin);
  const firstUploadedItemImg =
    items
      .map((it) => (Array.isArray(it.images) ? toAbsoluteUrl(it.images[0], origin) : ""))
      .find(Boolean) || "";
  // Always prioritize the merchant's own logo when sharing their storefront link,
  // falling back to their banner or uploaded product photo before Store254's mark.
  const storeImage =
    storeLogoUrl || storeBannerUrl || firstUploadedItemImg || `${origin}/assets/store254Logo.webp`;
  const robotsBase = isPreview
    ? "noindex, nofollow"
    : items.length === 0
      ? "noindex, follow"
      : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
  const includeBingMeta = !isPreview && origin.toLowerCase().endsWith(`.${PRIMARY_DOMAIN}`);
  const bingMetaTag = includeBingMeta
    ? `<meta name="msvalidate.01" content="${escapeHtml(BING_SITE_AUTH_TOKEN)}">`
    : "";

  const categoryById = new Map<string, SeoCategory>(categories.map((c) => [c.id, c]));
  const storeNode = buildStoreSchemaNode(origin, tenant);

  if (route.kind === "item") {
    const matchedItem = itemDetail?.item || items.find((it) => it.slug === route.slug);
    if (!matchedItem) {
      const missingTitle = `Item not found | ${tenant.name}`;
      return {
        status: 404,
        title: missingTitle,
        description: truncateSeoText(defaultStoreDesc),
        canonicalUrl: `${origin}/`,
        robots: "noindex, nofollow",
        headTagsHtml: `<link rel="canonical" href="${escapeHtml(origin)}/"><meta name="robots" content="noindex, nofollow">`,
        ssrStoreAddress: subdomainLabel,
        ssrStoreName: tenant.name,
        ssrStoreTagline: settings.tagline || "",
        ssrStoreDesc: defaultStoreDesc,
        ssrCategoryHtml: buildSsrCategoryLinksHtml(categories, ""),
        ssrItemsHtml: buildSsrItemCardsHtml(origin, items, currency, categories, tenant),
        ssrItemDetailHtml: "",
        downgradeBannerHeading: false,
      };
    }

    const cat = itemDetail?.category || (matchedItem.categoryId ? categoryById.get(matchedItem.categoryId) || null : null);
    const isService = matchedItem.itemType === "SERVICE";
    const isPortfolioItem = isPortfolioItemSeo(matchedItem, tenant, settings);
    const priceLabel = isPortfolioItem
      ? "Portfolio Project"
      : `${currency} ${Number(matchedItem.basePrice).toLocaleString()}`;
    const title = buildItemSeoTitle(matchedItem.title, priceLabel, tenant.name);
    const description = truncateSeoText(
      isPortfolioItem
        ? matchedItem.description
          ? `${matchedItem.description} Portfolio project by ${tenant.name}.`
          : `${matchedItem.title} — Portfolio project by ${tenant.name} (${subdomainLabel}) on Store254.`
        : `${isService ? "Book" : "Buy"} ${matchedItem.title} for ${priceLabel} from ${tenant.name} (${subdomainLabel}). ${matchedItem.description || "See product information and checkout options."}`
    );
    const canonicalUrl = `${origin}/item/${encodeURIComponent(matchedItem.slug)}`;
    const primaryItemImg =
      (Array.isArray(matchedItem.images) && toAbsoluteUrl(matchedItem.images[0], origin)) || storeImage;
    const itemSchema = buildItemSchemaNode(origin, tenant, matchedItem, cat?.name || null, itemDetail?.reviews || []);

    const breadcrumbs = [
      { "@type": "ListItem", position: 1, name: tenant.name, item: `${origin}/` },
      ...(cat
        ? [{ "@type": "ListItem", position: 2, name: cat.name, item: `${origin}/category/${encodeURIComponent(cat.slug)}` }]
        : []),
      { "@type": "ListItem", position: cat ? 3 : 2, name: matchedItem.title, item: canonicalUrl },
    ];

    const graph = {
      "@context": "https://schema.org",
      "@graph": [
        storeNode,
        itemSchema,
        {
          "@type": "BreadcrumbList",
          itemListElement: breadcrumbs,
        },
      ],
    };

    const availabilityText = getItemAvailabilityUrl(matchedItem).endsWith("InStock") ? "in stock" : "out of stock";
    const headTagsHtml = [
      `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">`,
      `<meta name="robots" content="${escapeHtml(robotsBase)}">`,
      ...(bingMetaTag ? [bingMetaTag] : []),
      `<meta property="og:type" content="${isService || isPortfolioItem ? "website" : "product"}">`,
      `<meta property="og:site_name" content="${escapeHtml(tenant.name)}">`,
      `<meta property="og:locale" content="en_KE">`,
      `<meta property="og:title" content="${escapeHtml(title)}">`,
      `<meta property="og:description" content="${escapeHtml(description)}">`,
      `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">`,
      `<meta property="og:image" content="${escapeHtml(primaryItemImg)}">`,
      `<meta property="og:image:alt" content="${escapeHtml(matchedItem.title)}">`,
      ...(storeLogoUrl ? [`<meta property="og:logo" content="${escapeHtml(storeLogoUrl)}">`] : []),
      ...(!isPortfolioItem
        ? [
            `<meta property="product:price:amount" content="${escapeHtml(String(matchedItem.basePrice))}">`,
            `<meta property="product:price:currency" content="${escapeHtml(currency)}">`,
            `<meta property="product:availability" content="${availabilityText}">`,
          ]
        : []),
      `<meta name="twitter:card" content="summary_large_image">`,
      `<meta name="twitter:title" content="${escapeHtml(title)}">`,
      `<meta name="twitter:description" content="${escapeHtml(description)}">`,
      `<meta name="twitter:image" content="${escapeHtml(primaryItemImg)}">`,
      `<script type="application/ld+json">${safeJsonLd(graph)}</script>`,
    ].join("");

    return {
      status: 200,
      title,
      description,
      canonicalUrl,
      robots: robotsBase,
      headTagsHtml,
      ssrStoreAddress: subdomainLabel,
      ssrStoreName: tenant.name,
      ssrStoreTagline: settings.tagline || "",
      ssrStoreDesc: defaultStoreDesc,
      ssrCategoryHtml: buildSsrCategoryLinksHtml(categories, cat?.slug || ""),
      ssrItemsHtml: buildSsrItemCardsHtml(origin, items, currency, categories, tenant),
      ssrItemDetailHtml: buildSsrItemDetailHtml(origin, tenant, matchedItem, cat),
      downgradeBannerHeading: true,
    };
  }

  if (route.kind === "category") {
    const cat = categories.find((c) => c.slug === route.slug);
    if (!cat) {
      return {
        status: 404,
        title: `Category not found | ${tenant.name}`,
        description: truncateSeoText(defaultStoreDesc),
        canonicalUrl: `${origin}/`,
        robots: "noindex, nofollow",
        headTagsHtml: `<link rel="canonical" href="${escapeHtml(origin)}/"><meta name="robots" content="noindex, nofollow">`,
        ssrStoreAddress: subdomainLabel,
        ssrStoreName: tenant.name,
        ssrStoreTagline: settings.tagline || "",
        ssrStoreDesc: defaultStoreDesc,
        ssrCategoryHtml: buildSsrCategoryLinksHtml(categories, ""),
        ssrItemsHtml: buildSsrItemCardsHtml(origin, items, currency, categories, tenant),
        ssrItemDetailHtml: "",
        downgradeBannerHeading: false,
      };
    }

    const childIds = new Set(categories.filter((c) => c.parentId === cat.id).map((c) => c.id));
    const filteredItems = items.filter((it) => it.categoryId === cat.id || (it.categoryId && childIds.has(it.categoryId)));
    const categoryRobots = isPreview
      ? "noindex, nofollow"
      : filteredItems.length === 0
        ? "noindex, follow"
        : robotsBase;
    const canonicalUrl = `${origin}/category/${encodeURIComponent(cat.slug)}`;
    const title = `${cat.name} — ${tenant.name} | Store254`;
    const description = truncateSeoText(
      cat.description ||
        `Browse ${cat.name} (${filteredItems.length} available) from ${tenant.name} (${subdomainLabel}). Order online with fast M-Pesa checkout.`
    );

    const graph = {
      "@context": "https://schema.org",
      "@graph": [
        storeNode,
        {
          "@type": "CollectionPage",
          "@id": `${canonicalUrl}#collection`,
          name: `${cat.name} | ${tenant.name}`,
          url: canonicalUrl,
          description,
          isPartOf: { "@id": `${origin}/#website` },
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: tenant.name, item: `${origin}/` },
            { "@type": "ListItem", position: 2, name: cat.name, item: canonicalUrl },
          ],
        },
        ...(filteredItems.length > 0
          ? [
              {
                "@type": "ItemList",
                name: `${cat.name} at ${tenant.name}`,
                itemListElement: filteredItems.slice(0, 30).map((it, idx) => ({
                  "@type": "ListItem",
                  position: idx + 1,
                  url: `${origin}/item/${encodeURIComponent(it.slug)}`,
                  item: buildItemSchemaNode(origin, tenant, it, cat.name),
                })),
              },
            ]
          : []),
      ],
    };

    const headTagsHtml = [
      `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">`,
      `<meta name="robots" content="${escapeHtml(categoryRobots)}">`,
      ...(bingMetaTag && !categoryRobots.startsWith("noindex") ? [bingMetaTag] : []),
      `<meta property="og:type" content="website">`,
      `<meta property="og:site_name" content="${escapeHtml(tenant.name)}">`,
      `<meta property="og:locale" content="en_KE">`,
      `<meta property="og:title" content="${escapeHtml(title)}">`,
      `<meta property="og:description" content="${escapeHtml(description)}">`,
      `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">`,
      `<meta property="og:image" content="${escapeHtml(storeImage)}">`,
      `<meta property="og:image:alt" content="${escapeHtml(`${cat.name} — ${tenant.name}`)}">`,
      ...(storeLogoUrl ? [`<meta property="og:logo" content="${escapeHtml(storeLogoUrl)}">`] : []),
      `<meta name="twitter:card" content="summary_large_image">`,
      `<meta name="twitter:title" content="${escapeHtml(title)}">`,
      `<meta name="twitter:description" content="${escapeHtml(description)}">`,
      `<meta name="twitter:image" content="${escapeHtml(storeImage)}">`,
      `<script type="application/ld+json">${safeJsonLd(graph)}</script>`,
    ].join("");

    return {
      status: 200,
      title,
      description,
      canonicalUrl,
      robots: categoryRobots,
      headTagsHtml,
      ssrStoreAddress: subdomainLabel,
      ssrStoreName: `${tenant.name} — ${cat.name}`,
      ssrStoreTagline: settings.tagline || "",
      ssrStoreDesc: cat.description || defaultStoreDesc,
      ssrCategoryHtml: buildSsrCategoryLinksHtml(categories, cat.slug),
      ssrItemsHtml: buildSsrItemCardsHtml(origin, filteredItems, currency, categories, tenant),
      ssrItemDetailHtml: "",
      downgradeBannerHeading: false,
    };
  }

  // Default: Storefront Home (/)
  const tagline = typeof settings.tagline === "string" && settings.tagline.trim() ? settings.tagline.trim() : "";
  const title = tagline
    ? `${tenant.name} — ${tagline} | Store254`
    : isPortfolioStore
      ? `${tenant.name} — Portfolio & Showcase | Store254`
      : `${tenant.name} — Shop Products & Services Online | Store254`;
  const topCats = categories.filter((c) => !c.parentId).slice(0, 4).map((c) => c.name);
  const catSummary = topCats.length > 0 ? ` Browse ${topCats.join(", ")}.` : "";
  const description = truncateSeoText(
    `${tenant.name} (${subdomainLabel}): ${
      settings.description ||
      tagline ||
      (isPortfolioStore
        ? "Explore portfolio projects and creative work on Store254."
        : "Shop online directly from this Kenyan store with M-Pesa.")
    }${catSummary}`
  );
  const canonicalUrl = `${origin}/`;

  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      storeNode,
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        name: tenant.name,
        alternateName: subdomainLabel,
        url: `${origin}/`,
        publisher: { "@id": `${origin}/#store` },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${origin}/?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
      ...(items.length > 0
        ? [
            {
              "@type": "OfferCatalog",
              "@id": `${origin}/#catalog`,
              name: `${tenant.name} Catalog`,
              itemListElement: items.slice(0, 30).map((it, idx) => {
                const catName = it.categoryId ? categoryById.get(it.categoryId)?.name || null : null;
                return {
                  "@type": "ListItem",
                  position: idx + 1,
                  url: `${origin}/item/${encodeURIComponent(it.slug)}`,
                  item: buildItemSchemaNode(origin, tenant, it, catName),
                };
              }),
            },
          ]
        : []),
    ],
  };

  const headTagsHtml = [
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">`,
    `<meta name="robots" content="${escapeHtml(robotsBase)}">`,
    ...(bingMetaTag ? [bingMetaTag] : []),
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${escapeHtml(tenant.name)}">`,
    `<meta property="og:locale" content="en_KE">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">`,
    `<meta property="og:image" content="${escapeHtml(storeImage)}">`,
    `<meta property="og:image:alt" content="${escapeHtml(tenant.name)}">`,
    ...(storeLogoUrl ? [`<meta property="og:logo" content="${escapeHtml(storeLogoUrl)}">`] : []),
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(description)}">`,
    `<meta name="twitter:image" content="${escapeHtml(storeImage)}">`,
    `<script type="application/ld+json">${safeJsonLd(graph)}</script>`,
  ].join("");

  return {
    status: 200,
    title,
    description,
    canonicalUrl,
    robots: robotsBase,
    headTagsHtml,
    ssrStoreAddress: subdomainLabel,
    ssrStoreName: tenant.name,
    ssrStoreTagline: tagline,
    ssrStoreDesc: defaultStoreDesc,
    ssrCategoryHtml: buildSsrCategoryLinksHtml(categories, ""),
    ssrItemsHtml: buildSsrItemCardsHtml(origin, items, currency, categories, tenant),
    ssrItemDetailHtml: "",
    downgradeBannerHeading: false,
  };
}
