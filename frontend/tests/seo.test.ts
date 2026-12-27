import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildComparisonPageHtml } from "../src/comparison-page.ts";
import worker from "../src/worker.ts";
import {
  BING_SITE_AUTH_TOKEN,
  DIRECTORY_CATEGORIES,
  INDEXNOW_KEY,
  buildBingSiteAuthXml,
  buildIndexNowKeyFile,
  buildItemSeoTitle,
  buildOpenSearchXml,
  buildPlatformAboutHtml,
  buildPlatformHelpHtml,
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
  extractTenantSubdomain,
  filterIndexableStores,
  getDirectoryHubForBusinessType,
  parseStorefrontRoute,
  resolveTenantCanonicalOrigin,
  safeJsonLd,
  sanitizeSlug,
} from "../src/seo.ts";

const sampleStores = [
  {
    id: "tenant-alice-babycare-101",
    name: "Alice Baby Care",
    subdomain: "alicebabycare",
    businessType: "RETAIL",
    currency: "KES",
    settings: {
      tagline: "Gentle essentials for babies & moms",
      description: "Quality strollers, carriers, and baby care in Nairobi.",
      bannerUrl: "/api/media/tenant-alice-babycare-101/banner.webp",
      logoUrl: "/api/media/tenant-alice-babycare-101/logo.webp",
      contactPhone: "+254712345678",
      socialLinks: { instagram: "@alicebabycare", whatsapp: "0712345678" },
    },
    updatedAt: "2026-11-12T10:00:00.000Z",
  },
];

const samplePayload = {
  tenant: {
    id: "tenant-alice-babycare-101",
    name: "Alice Baby Care",
    subdomain: "alicebabycare",
    customDomain: null,
    businessType: "RETAIL",
    currency: "KES",
    status: "ACTIVE",
    settings: sampleStores[0].settings,
  },
  categories: [
    { id: "cat-1", name: "Baby Carriers", slug: "baby-carriers", parentId: null, description: "Ergonomic carriers" },
    { id: "cat-2", name: "Consulting", slug: "consulting", parentId: null, description: "Newborn consultations" },
  ],
  items: [
    {
      id: "item-1",
      categoryId: "cat-1",
      title: "Ergobaby Omni 360 Carrier",
      slug: "ergobaby-omni-360-carrier",
      description: "Breathable mesh baby carrier with lumbar support. </script><script>alert(1)</script>",
      itemType: "PHYSICAL",
      basePrice: 8500,
      compareAtPrice: 9800,
      sku: "ERG-360",
      trackInventory: true,
      stockQuantity: 12,
      images: ["/api/media/tenant-alice-babycare-101/carrier.webp"],
      attributes: { brand: "Ergobaby", color: "Graphite" },
      variants: [
        { id: "v1", title: "Graphite", price: 8500, stockQuantity: 8 },
        { id: "v2", title: "Midnight Blue", price: 8900, stockQuantity: 4 },
      ],
      reviewCount: 4,
      avgRating: 4.8,
      updatedAt: "2026-11-12T12:00:00.000Z",
    },
    {
      id: "item-2",
      categoryId: "cat-2",
      title: "Newborn Sleep Consultation",
      slug: "newborn-sleep-consultation",
      description: "60-minute private nursery & sleep coaching session.",
      itemType: "SERVICE",
      basePrice: 3500,
      stockQuantity: 0,
      trackInventory: false,
      images: [],
      attributes: { duration_minutes: 60 },
      variants: [],
      reviewCount: 2,
      avgRating: 5.0,
      updatedAt: "2026-11-11T09:00:00.000Z",
    },
  ],
};

test("host classification and canonical resolution keep subdomains independent", () => {
  assert.equal(classifyHost("store254.co.ke").isPlatformRoot, true);
  assert.equal(classifyHost("alicebabycare.store254.co.ke").isPlatformRoot, false);
  assert.equal(classifyHost("store254-frontend.workers.dev").isPreviewHost, true);

  assert.equal(extractTenantSubdomain("faithfashionshoes.store254.co.ke"), "faithfashionshoes");
  assert.equal(extractTenantSubdomain("fand.store254.co.ke"), "fand");
  assert.equal(extractTenantSubdomain("store254.co.ke"), null);
  assert.equal(extractTenantSubdomain("www.store254.co.ke"), null);
  assert.equal(extractTenantSubdomain("api.store254.co.ke"), null);
  assert.equal(extractTenantSubdomain("alicebabycare.localhost"), "alicebabycare");
  assert.equal(extractTenantSubdomain("royal.localhost:8787"), "royal");
  assert.equal(extractTenantSubdomain("customdomain.com"), null);

  assert.equal(
    resolveTenantCanonicalOrigin(new URL("https://store254.co.ke/?store=alicebabycare"), samplePayload.tenant),
    "https://alicebabycare.store254.co.ke"
  );
  assert.equal(
    resolveTenantCanonicalOrigin(new URL("https://shop.alicebabycare.co.ke/"), {
      subdomain: "alicebabycare",
      customDomain: "shop.alicebabycare.co.ke",
    }),
    "https://shop.alicebabycare.co.ke"
  );
});

test("parseStorefrontRoute recognizes home, category, item, and admin routes", () => {
  assert.deepEqual(parseStorefrontRoute("/"), { kind: "home" });
  assert.deepEqual(parseStorefrontRoute("/category/baby-carriers"), { kind: "category", slug: "baby-carriers" });
  assert.deepEqual(parseStorefrontRoute("/item/ergobaby-omni-360-carrier"), {
    kind: "item",
    slug: "ergobaby-omni-360-carrier",
  });
  assert.deepEqual(parseStorefrontRoute("/admin.html"), { kind: "admin" });
});

test("robots.txt allows uploaded product media, blocks admin/API JSON, and blocks preview hosts", () => {
  const rootRobots = buildRobotsTxt({
    isPreview: false,
    canonicalOrigin: "https://store254.co.ke",
    stores: sampleStores,
    includePlatformIndex: true,
  });
  assert.match(rootRobots, /Allow: \/api\/media\//);
  assert.match(rootRobots, /Allow: \/api\/platform\/search\//);
  assert.match(rootRobots, /Allow: \/api\/platform\/stores/);
  assert.match(rootRobots, /Allow: \/api\/items/);
  assert.match(rootRobots, /Disallow: \/api\//);
  assert.match(rootRobots, /Disallow: \/admin/);
  assert.match(rootRobots, /Disallow: \/offline\.html/);
  assert.match(rootRobots, /Sitemap: https:\/\/store254\.co\.ke\/sitemap-index\.xml/);
  assert.match(rootRobots, /Sitemap: https:\/\/store254\.co\.ke\/sitemap\.xml/);
  assert.match(rootRobots, /Sitemap: https:\/\/alicebabycare\.store254\.co\.ke\/sitemap\.xml/);

  const storeRobots = buildRobotsTxt({
    isPreview: false,
    canonicalOrigin: "https://alicebabycare.store254.co.ke",
  });
  assert.match(storeRobots, /Sitemap: https:\/\/alicebabycare\.store254\.co\.ke\/sitemap\.xml/);

  const previewRobots = buildRobotsTxt({
    isPreview: true,
    canonicalOrigin: "https://store254-frontend.workers.dev",
  });
  assert.equal(previewRobots, "User-agent: *\nDisallow: /\n");
});

test("sitemaps include root marketplace index, /stores, plus store homepage, categories, products, and services", () => {
  const rootSitemap = buildPlatformSitemapXml(sampleStores);
  assert.match(rootSitemap, /<loc>https:\/\/store254\.co\.ke\/<\/loc>/);
  assert.match(rootSitemap, /<loc>https:\/\/store254\.co\.ke\/stores<\/loc>/);

  const indexXml = buildPlatformSitemapIndexXml(sampleStores);
  assert.match(indexXml, /<loc>https:\/\/alicebabycare\.store254\.co\.ke\/sitemap\.xml<\/loc>/);

  const storeXml = buildStorefrontSitemapXml("https://alicebabycare.store254.co.ke", samplePayload);
  assert.match(storeXml, /<loc>https:\/\/alicebabycare\.store254\.co\.ke\/<\/loc>/);
  assert.match(storeXml, /<loc>https:\/\/alicebabycare\.store254\.co\.ke\/category\/baby-carriers<\/loc>/);
  assert.match(storeXml, /<loc>https:\/\/alicebabycare\.store254\.co\.ke\/item\/ergobaby-omni-360-carrier<\/loc>/);
  assert.match(storeXml, /<loc>https:\/\/alicebabycare\.store254\.co\.ke\/item\/newborn-sleep-consultation<\/loc>/);
  assert.match(storeXml, /<image:loc>https:\/\/alicebabycare\.store254\.co\.ke\/api\/media\/tenant-alice-babycare-101\/carrier\.webp<\/image:loc>/);
});

test("platform root SSR injects followable direct subdomain links, /stores canonical, and Store254 brand authority schema", () => {
  const platformSeo = buildPlatformSeoData(sampleStores, false, { view: "home" });
  assert.match(platformSeo.headTagsHtml, /rel="canonical" href="https:\/\/store254\.co\.ke\/"/);
  assert.match(platformSeo.headTagsHtml, /"alternateName":\["Store254\.co\.ke","Store 254"\]/);
  assert.match(platformSeo.headTagsHtml, /"@type":"SearchAction"/);
  assert.match(platformSeo.headTagsHtml, /Alice Baby Care/);
  assert.match(platformSeo.ssrStoresHtml, /href="https:\/\/alicebabycare\.store254\.co\.ke\/"/);
  assert.match(platformSeo.ssrHomeHubsHtml, /href="\/stores"/);
  assert.match(platformSeo.ssrHomeHubsHtml, /href="\/directory"/);
  assert.match(platformSeo.ssrHomeHubsHtml, /href="https:\/\/alicebabycare\.store254\.co\.ke\/"/);

  const storesSeo = buildPlatformSeoData(sampleStores, false, { view: "stores" });
  assert.match(storesSeo.headTagsHtml, /rel="canonical" href="https:\/\/store254\.co\.ke\/stores"/);
  assert.match(storesSeo.headTagsHtml, /"@type":"CollectionPage"/);

  const previewSeo = buildPlatformSeoData(sampleStores, true);
  assert.equal(previewSeo.robots, "noindex, nofollow");
});

test("storefront home SEO targets exact brand & subdomain searches with OfferCatalog schema", () => {
  const seo = buildStorefrontSeoData({
    origin: "https://alicebabycare.store254.co.ke",
    route: { kind: "home" },
    payload: samplePayload,
    isPreview: false,
  });

  assert.equal(seo.status, 200);
  assert.ok(seo.title.startsWith("Alice Baby Care"));
  assert.match(seo.headTagsHtml, /rel="canonical" href="https:\/\/alicebabycare\.store254\.co\.ke\/"/);
  assert.match(seo.headTagsHtml, /"alternateName":\["alicebabycare","alicebabycare\.store254\.co\.ke"\]/);
  assert.match(seo.headTagsHtml, /"memberOf":\{"@type":"Organization","@id":"https:\/\/store254\.co\.ke\/#organization"/);
  assert.match(seo.headTagsHtml, /"@type":"OfferCatalog"/);
  assert.match(
    seo.headTagsHtml,
    /<meta property="og:image" content="https:\/\/alicebabycare\.store254\.co\.ke\/api\/media\/tenant-alice-babycare-101\/logo\.webp">/
  );
  assert.match(
    seo.headTagsHtml,
    /<meta property="og:logo" content="https:\/\/alicebabycare\.store254\.co\.ke\/api\/media\/tenant-alice-babycare-101\/logo\.webp">/
  );
  assert.match(
    seo.headTagsHtml,
    /<meta name="twitter:image" content="https:\/\/alicebabycare\.store254\.co\.ke\/api\/media\/tenant-alice-babycare-101\/logo\.webp">/
  );
  assert.match(seo.ssrItemsHtml, /href="\/item\/ergobaby-omni-360-carrier"/);
  assert.match(seo.ssrCategoryHtml, /href="\/category\/baby-carriers"/);
});

test("product and service pages emit rich Product/Service schema, breadcrumbs, and XSS-safe JSON-LD", () => {
  const productSeo = buildStorefrontSeoData({
    origin: "https://alicebabycare.store254.co.ke",
    route: { kind: "item", slug: "ergobaby-omni-360-carrier" },
    payload: samplePayload,
    itemDetail: {
      tenant: samplePayload.tenant,
      item: samplePayload.items[0],
      category: samplePayload.categories[0],
      reviews: [{ customerName: "Grace", rating: 5, comment: "Super comfortable!" }],
    },
    isPreview: false,
  });

  assert.equal(productSeo.status, 200);
  assert.equal(productSeo.downgradeBannerHeading, true);
  assert.match(productSeo.title, /^Ergobaby Omni 360 Carrier \(KES 8,500\) \| Alice Baby Care$/);
  assert.match(productSeo.headTagsHtml, /"@type":"Product"/);
  assert.match(productSeo.headTagsHtml, /"@type":"AggregateOffer"/);
  assert.match(productSeo.headTagsHtml, /"priceCurrency":"KES"/);
  assert.match(productSeo.headTagsHtml, /"@type":"AggregateRating"/);
  assert.match(productSeo.headTagsHtml, /"@type":"BreadcrumbList"/);
  assert.doesNotMatch(productSeo.headTagsHtml, /<\/script><script>/);
  assert.match(productSeo.ssrItemDetailHtml, /<h1[^>]*>Ergobaby Omni 360 Carrier<\/h1>/);

  const serviceSeo = buildStorefrontSeoData({
    origin: "https://alicebabycare.store254.co.ke",
    route: { kind: "item", slug: "newborn-sleep-consultation" },
    payload: samplePayload,
    isPreview: false,
  });

  assert.equal(serviceSeo.status, 200);
  assert.match(serviceSeo.headTagsHtml, /"@type":"Service"/);
  assert.match(serviceSeo.headTagsHtml, /"@type":"LocalBusiness"/);
  assert.match(serviceSeo.headTagsHtml, /"price":"3500"/);

  const missingSeo = buildStorefrontSeoData({
    origin: "https://alicebabycare.store254.co.ke",
    route: { kind: "item", slug: "missing-product" },
    payload: samplePayload,
    isPreview: false,
  });
  assert.equal(missingSeo.status, 404);
  assert.equal(missingSeo.robots, "noindex, nofollow");

  assert.equal(safeJsonLd({ a: "</script>" }), '{"a":"\\u003c/script\\u003e"}');
});

test("thin or empty storefronts auto-noindex and are excluded from directory and sitemaps", () => {
  const emptyStoreSeo = buildStorefrontSeoData({
    origin: "https://newemptyshop.store254.co.ke",
    route: { kind: "home" },
    payload: {
      ...samplePayload,
      tenant: { ...samplePayload.tenant, name: "New Empty Shop", subdomain: "newemptyshop" },
      items: [],
    },
    isPreview: false,
  });
  assert.equal(emptyStoreSeo.robots, "noindex, follow");
  assert.match(emptyStoreSeo.headTagsHtml, /content="noindex, follow"/);

  const emptySitemap = buildStorefrontSitemapXml("https://newemptyshop.store254.co.ke", {
    ...samplePayload,
    items: [],
  });
  assert.doesNotMatch(emptySitemap, /<url>/);

  const mixedStores = [
    ...sampleStores,
    { id: "tenant-empty", name: "Empty Signup", subdomain: "emptyshop", businessType: "RETAIL", itemCount: 0 },
    { id: "tenant-demo-retail", name: "Demo Store", subdomain: "demo", businessType: "RETAIL", itemCount: 10 },
  ];
  const indexable = filterIndexableStores(mixedStores);
  assert.equal(indexable.length, 1);
  assert.equal(indexable[0].subdomain, "alicebabycare");
});

test("directory hubs paginate active stores, emit prev/next canonicals, and connect store category hubs", () => {
  const manyStores = Array.from({ length: 105 }, (_, i) => ({
    id: `tenant-${i}`,
    name: `Kenya Shop ${i + 1}`,
    subdomain: `kenyashop-${i + 1}`,
    businessType: i % 2 === 0 ? "RETAIL" : "ELECTRONICS",
    itemCount: 3,
    settings: { tagline: "Quality items" },
  }));

  const page2 = buildPlatformDirectoryHtml(manyStores, { page: 2, isPreview: false });
  assert.equal(page2.status, 200);
  assert.match(page2.html, /<link rel="canonical" href="https:\/\/store254\.co\.ke\/directory\?page=2">/);
  assert.match(page2.html, /<link rel="prev" href="https:\/\/store254\.co\.ke\/directory">/);
  assert.match(page2.html, /https:\/\/kenyashop-105\.store254\.co\.ke\//);

  const retailHub = buildPlatformDirectoryHtml(manyStores, { categorySlug: "retail", page: 1 });
  assert.equal(retailHub.status, 200);
  assert.match(retailHub.html, /Retail Online Stores/);

  const badHub = buildPlatformDirectoryHtml(manyStores, { categorySlug: "unknown-cat" });
  assert.equal(badHub.status, 404);
  assert.equal(badHub.robots, "noindex, nofollow");

  assert.deepEqual(getDirectoryHubForBusinessType("ELECTRONICS"), {
    href: "https://store254.co.ke/directory/electronics",
    label: "More Electronics Stores",
    slug: "electronics",
  });
});

test("sanitizeSlug blocks fintech and auth phishing subdomains", () => {
  for (const blocked of ["mpesa", "safaricom", "pay", "checkout", "login", "verify", "admin"]) {
    assert.equal(sanitizeSlug(blocked), "", `expected ${blocked} to be rejected`);
  }
  assert.equal(sanitizeSlug("alice-baby-shop"), "alice-baby-shop");
});

test("about, help and legal pages describe the active comparison marketplace", () => {
  const docs = [
    [buildPlatformAboutHtml, "/about", "Why Store254"],
    [buildPlatformHelpHtml, "/help", "Help &amp; FAQs"],
    [buildPlatformTermsHtml, "/terms", "Terms &amp; Conditions"],
    [buildPlatformPrivacyHtml, "/privacy", "Privacy Policy"],
  ] as const;
  for (const [build, path, heading] of docs) {
    const page = build(false);
    assert.equal(page.status, 200);
    assert.match(page.robots, /^index, follow/);
    assert.ok(page.html.includes(`<link rel="canonical" href="https://store254.co.ke${path}">`));
    assert.ok(page.html.includes(`<h1>${heading}</h1>`));
    assert.ok(page.html.includes('href="/#seller"'));
    assert.ok(page.html.includes('href="/#report"'));
    assert.ok(page.html.includes('href="/styles/support-pages.css?'));
    assert.match(page.html, /Kayzen Labs Software Company Limited/);
    assert.match(page.html, /support@store254\.co\.ke/);
    assert.doesNotMatch(page.html, /open your store|M-Pesa STK Push|Daraja API|staff accounts|subscription fees|cart\/checkout|onboard-store\.webp/i);
    assert.match(build(true).robots, /noindex, nofollow/);
  }
  const about = buildPlatformAboutHtml(false);
  assert.match(about.html, /"@type":"AboutPage"/);
  for (const benefit of ["Find a better deal", "Save time shopping", "Find sellers near you", "Compare more than price", "See where prices come from", "Buy directly, safely"]) assert.ok(about.html.includes(`<strong>${benefit}.</strong>`));
  assert.doesNotMatch(about.html, /Prices in Kenyan shillings\./i);
  assert.match(about.html, /Never pay a seller in advance\./i);
  const terms = buildPlatformTermsHtml(false);
  for (const id of ["copyright","jiji-listings","price-accuracy","payments"]) assert.ok(terms.html.includes(`id="${id}"`));
  assert.match(terms.html, /Kenya Copyright Act/);
  assert.match(terms.html, /Nothing in these terms excludes or limits liability or consumer rights/);
  assert.match(terms.html, /Store254 does not operate a checkout or collect purchase funds/);
  const privacy = buildPlatformPrivacyHtml(false);
  assert.match(privacy.html, /Kenya Data Protection Act, 2019/);
  assert.match(privacy.html, /review email is not published/);
  assert.match(privacy.html, /Office of the Data Protection Commissioner/);
  const rootSitemap = buildPlatformSitemapXml(sampleStores);
  for (const path of ["/about","/terms","/privacy"]) assert.ok(rootSitemap.includes(`<loc>https://store254.co.ke${path}</loc>`));
  const platformSeo = buildPlatformSeoData(sampleStores, false);
  assert.match(platformSeo.headTagsHtml, /Kayzen Labs Software Company Limited/);
});

test("Bing verification, Firefox OpenSearch, favicon.ico, and cross-engine meta tags are ready", () => {
  const bingXml = buildBingSiteAuthXml();
  assert.match(bingXml, /<user>AC7BD4DB427A63D2264DB121A7803908<\/user>/);

  const staticBingFile = readFileSync(new URL("../BingSiteAuth.xml", import.meta.url), "utf8");
  assert.match(staticBingFile, new RegExp(`<user>${BING_SITE_AUTH_TOKEN}</user>`));

  const faviconBuf = readFileSync(new URL("../favicon.ico", import.meta.url));
  assert.equal(faviconBuf.readUInt16LE(0), 0);
  assert.equal(faviconBuf.readUInt16LE(2), 1);
  assert.equal(faviconBuf.readUInt16LE(4), 1);

  const openSearchXml = buildOpenSearchXml({
    origin: "https://store254.co.ke",
    shortName: "Store254",
    description: "Search Kenyan online stores on Store254.",
  });
  assert.match(openSearchXml, /xmlns:moz="http:\/\/www\.mozilla\.org\/2006\/browser\/search\/"/);
  assert.match(openSearchXml, /<Url type="text\/html" method="get" template="https:\/\/store254\.co\.ke\/\?q=\{searchTerms\}"\/>/);
  assert.match(openSearchXml, /<moz:SearchForm>https:\/\/store254\.co\.ke\/<\/moz:SearchForm>/);

  const platformSeo = buildPlatformSeoData(sampleStores, false);
  assert.match(platformSeo.headTagsHtml, new RegExp(`<meta name="msvalidate\\.01" content="${BING_SITE_AUTH_TOKEN}">`));

  const previewSeo = buildPlatformSeoData(sampleStores, true);
  assert.doesNotMatch(previewSeo.headTagsHtml, /msvalidate\.01/);

  const subdomainSeo = buildStorefrontSeoData({
    origin: "https://alicebabycare.store254.co.ke",
    route: { kind: "home" },
    payload: samplePayload,
    isPreview: false,
  });
  assert.match(subdomainSeo.headTagsHtml, new RegExp(`msvalidate\\.01.*${BING_SITE_AUTH_TOKEN}`));

  const customDomainSeo = buildStorefrontSeoData({
    origin: "https://shop.alicebabycare.co.ke",
    route: { kind: "home" },
    payload: samplePayload,
    isPreview: false,
  });
  assert.doesNotMatch(customDomainSeo.headTagsHtml, /msvalidate\.01/);

  const about = buildPlatformAboutHtml(false);
  assert.match(about.html, /<link rel="search" type="application\/opensearchdescription\+xml"/);
  assert.match(about.html, /<link rel="icon" type="image\/x-icon" href="https:\/\/store254\.co\.ke\/favicon\.ico">/);
  assert.match(about.html, /<link rel="icon" type="image\/png" sizes="192x192"/);
  assert.match(about.html, new RegExp(`msvalidate\\.01.*${BING_SITE_AUTH_TOKEN}`));

  const terms = buildPlatformTermsHtml(false);
  assert.match(terms.html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(terms.html, /<link rel="search" type="application\/opensearchdescription\+xml"/);
});

test("empty categories are excluded from sitemap and marked noindex, IndexNow key is consistent, and titles/descriptions stay concise", () => {
  assert.equal(buildIndexNowKeyFile(), INDEXNOW_KEY);
  assert.match(INDEXNOW_KEY, /^[a-f0-9]{32}$/);

  const longTitle = buildItemSeoTitle(
    "Kitenge Shirts For Men Custom Tailored African Print",
    "KES 500",
    "FANICE BEAUTY AND DESIGN"
  );
  assert.ok(Array.from(longTitle).length <= 60, `Expected <= 60 chars, got ${Array.from(longTitle).length}: ${longTitle}`);
  assert.match(longTitle, /^Kitenge Shirts For Men Custom Tailored African/);
  assert.match(longTitle, /\(KES 500\)$/);

  const payloadWithEmptyCat = {
    ...samplePayload,
    categories: [
      ...samplePayload.categories,
      { id: "cat-empty", name: "Empty Shoes", slug: "empty-shoes", parentId: null, description: null },
    ],
  };

  const sitemap = buildStorefrontSitemapXml("https://alicebabycare.store254.co.ke", payloadWithEmptyCat);
  assert.match(sitemap, /\/category\/baby-carriers/);
  assert.doesNotMatch(sitemap, /\/category\/empty-shoes/);

  const emptyCatSeo = buildStorefrontSeoData({
    origin: "https://alicebabycare.store254.co.ke",
    route: { kind: "category", slug: "empty-shoes" },
    payload: payloadWithEmptyCat,
    isPreview: false,
  });
  assert.equal(emptyCatSeo.status, 200);
  assert.equal(emptyCatSeo.robots, "noindex, follow");
  assert.match(emptyCatSeo.headTagsHtml, /<meta name="robots" content="noindex, follow">/);
  assert.doesNotMatch(emptyCatSeo.headTagsHtml, /msvalidate\.01/);

  const homeSeo = buildPlatformSeoData(sampleStores, false);
  assert.ok(homeSeo.description.length <= 160, `Home description too long: ${homeSeo.description.length}`);

  const aboutPage = buildPlatformAboutHtml(false);
  const aboutDesc = aboutPage.html.match(/<meta name="description" content="([^"]*)">/)?.[1] || "";
  assert.ok(aboutDesc.length <= 160, `About description too long: ${aboutDesc.length}`);

  const termsPage = buildPlatformTermsHtml(false);
  const termsDesc = termsPage.html.match(/<meta name="description" content="([^"]*)">/)?.[1] || "";
  assert.ok(termsDesc.length <= 160, `Terms description too long: ${termsDesc.length}`);

  const privacyPage = buildPlatformPrivacyHtml(false);
  const privacyDesc = privacyPage.html.match(/<meta name="description" content="([^"]*)">/)?.[1] || "";
  assert.ok(privacyDesc.length <= 160, `Privacy description too long: ${privacyDesc.length}`);
});

test("DIRECTORY_CATEGORIES includes portfolio & transport-rides and Portfolio Mode omits KES 0 in SSR & schema", () => {
  const slugs = new Map(DIRECTORY_CATEGORIES.map((c) => [c.enumType, c]));
  assert.equal(slugs.get("PORTFOLIO")?.slug, "portfolio");
  assert.equal(slugs.get("TRANSPORT_RIDES")?.slug, "transport-rides");
  assert.equal(getDirectoryHubForBusinessType("PORTFOLIO").slug, "portfolio");
  assert.equal(getDirectoryHubForBusinessType("TRANSPORT_RIDES").slug, "transport-rides");

  const portfolioPayload = {
    tenant: {
      id: "tenant-studio-nairobi-202",
      name: "Nairobi Creative Studio",
      subdomain: "nairobicreative",
      businessType: "PORTFOLIO",
      currency: "KES",
      settings: {
        portfolioMode: true,
        tagline: "Brand systems & web architecture",
        description: "Portfolio showcase of digital products and visual identity systems in Nairobi.",
      },
    },
    categories: [{ id: "cat-web", name: "Web Apps", slug: "web-apps" }],
    items: [
      {
        id: "item-proj-1",
        categoryId: "cat-web",
        title: "Savannah Fintech Dashboard",
        slug: "savannah-fintech-dashboard",
        description: "End-to-end UX and frontend platform for mobile wallet settlements.",
        itemType: "SERVICE",
        basePrice: 0,
        images: ["/api/media/tenant-studio-nairobi-202/project1.webp"],
        metadata: {
          isPortfolioProject: true,
          projectUrl: "https://example.org/savannah-fintech",
        },
        isFeatured: true,
      },
    ],
  };

  const homeSeo = buildStorefrontSeoData({
    origin: "https://nairobicreative.store254.co.ke",
    route: { kind: "home" },
    payload: portfolioPayload,
    isPreview: false,
  });
  assert.match(homeSeo.ssrItemsHtml, /Portfolio Project/);
  assert.doesNotMatch(homeSeo.ssrItemsHtml, /KES\s*0\b/i);

  const itemSeo = buildStorefrontSeoData({
    origin: "https://nairobicreative.store254.co.ke",
    route: { kind: "item", slug: "savannah-fintech-dashboard" },
    payload: portfolioPayload,
    isPreview: false,
  });
  assert.equal(itemSeo.status, 200);
  assert.match(itemSeo.title, /Portfolio Project/);
  assert.doesNotMatch(itemSeo.title, /KES\s*0\b/i);
  assert.doesNotMatch(itemSeo.headTagsHtml, /product:price:amount/);
  assert.match(itemSeo.headTagsHtml, /"@type":"CreativeWork"/);
  assert.match(itemSeo.ssrItemDetailHtml, /Portfolio Project/);
  assert.match(itemSeo.ssrItemDetailHtml, /https:\/\/example\.org\/savannah-fintech/);
  assert.doesNotMatch(itemSeo.ssrItemDetailHtml, /KES\s*0\b/i);

  // Also test non-PORTFOLIO store where single item has basePrice: 0
  const zeroPriceRetailSeo = buildStorefrontSeoData({
    origin: "https://alicebabycare.store254.co.ke",
    route: { kind: "item", slug: "free-sample-guide" },
    payload: {
      tenant: sampleStores[0],
      categories: [],
      items: [
        {
          id: "item-zero",
          title: "Lookbook Case Study",
          slug: "free-sample-guide",
          description: "Showcase work.",
          itemType: "SERVICE",
          basePrice: 0,
        },
      ],
    },
    isPreview: false,
  });
  assert.match(zeroPriceRetailSeo.title, /Portfolio Project/);
  assert.doesNotMatch(zeroPriceRetailSeo.ssrItemDetailHtml, /KES\s*0\b/i);
});


test("buyer warning appears before seller offers and is consistent across public guidance", () => {
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(home, /aria-label="Buyer safety"/);
  assert.ok(home.indexOf("Never pay a seller in advance.") < home.indexOf('id="product-grid"'));
  for (const page of [home, buildPlatformHelpHtml(false).html, buildPlatformAboutHtml(false).html, buildPlatformTermsHtml(false).html]) {
    assert.match(page, /Never pay a seller in advance\./i);
    assert.match(page, /price comparison service|Store254 is not the seller/i);
  }
  for (const offers of [[], [{ sellerName: "Example shop", price: 4000, productUrl: "https://example.com/product" }]]) {
    const html = buildComparisonPageHtml({ id: "fixture", title: "Fixture product", offers }, "fixture");
    const warning = html.indexOf('aria-label="Buyer safety"');
    assert.ok(warning > html.indexOf('id="compare-sellers"'));
    assert.ok(warning < html.indexOf('id="cmp-offers-list"'));
    assert.equal(html.match(/Never pay a seller in advance\./g)?.length, 1);
    assert.match(html, /Store254 is a price comparison service, not a seller\./);
    assert.match(html, /payment on delivery through their official checkout/);
    assert.match(html, /href="\/help#buying">Buying safely<\/a>/);
  }
});

function comparisonJsonLd(html: string) {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(match);
  return JSON.parse(match[1]);
}
const comparisonFixture = {
  title: "Acme X40 40-inch Smart TV",
  brand: "Acme",
  model: "X40",
  imageUrl: "/api/media/platform/acme-x40.webp",
};
const freshPrice = {
  sellerName: "Example dealer",
  productUrl: "https://example.com/x40",
  price: 20000,
  priceRefreshStatus: "VERIFIED",
  priceCheckedAt: new Date().toISOString(),
};
test("comparison search/image metadata uses the exact product and KES price, not a merchant sale", () => {
  const html = buildComparisonPageHtml({
    ...comparisonFixture,
    offers: [
      freshPrice,
      { sellerName: "Classified advert", price: 800, productUrl: "https://jiji.co.ke/x40" },
      { sellerName: "Sold out", price: 900, priceRefreshStatus: "OUT_OF_STOCK" },
    ],
  }, "acme-x40");
  const schema = comparisonJsonLd(html);
  assert.equal(schema["@type"], "Product");
  assert.equal(schema.name, comparisonFixture.title);
  assert.deepEqual(schema.brand, { "@type": "Brand", name: "Acme" });
  assert.equal(schema.model, "X40");
  assert.equal(schema.url, "https://store254.co.ke/compare/acme-x40");
  assert.deepEqual(schema.image, ["https://store254.co.ke/api/media/platform/acme-x40.webp"]);
  assert.deepEqual(schema.offers, {
    "@type": "AggregateOffer", priceCurrency: "KES", lowPrice: 20000,
    highPrice: 20000, offerCount: 1, availability: "https://schema.org/InStock",
  });
  assert.match(html, /<title>Acme X40 40-inch Smart TV \(From KES 20,000\) \| Store254<\/title>/);
  assert.match(html, /property="og:title" content="Acme X40 40-inch Smart TV \(From KES 20,000\) \| Store254"/);
  assert.match(html, /property="og:image:alt" content="Acme X40 40-inch Smart TV"/);
  assert.match(html, /id="cmp-main-img"[^>]*alt="Acme X40 40-inch Smart TV"/);
  assert.match(html, /property="product:price:amount" content="20000"/);
  assert.equal(schema.gtin, undefined);
  assert.equal(schema.mpn, undefined);
});

test("comparison offers aggregate reviewed list prices without making up stock or identifiers", () => {
  const html = buildComparisonPageHtml({
    title: "Generic example product", imageUrl: "/api/media/platform/item.webp",
    offers: [freshPrice, { sellerName: "Manual seller", price: 21000, createdAt: new Date().toISOString() }],
  }, "example");
  const schema = comparisonJsonLd(html);
  assert.deepEqual(schema.offers, {
    "@type": "AggregateOffer", priceCurrency: "KES", lowPrice: 20000, highPrice: 21000, offerCount: 2,
  });
  assert.equal(schema.brand, undefined);
  assert.equal(schema.model, undefined);
  assert.equal(schema.gtin, undefined);
});

test("photos absent or excluded from crawler use do not produce incomplete Product rich markup", () => {
  const icecatPath = "/api/platform/comparisons/icecat-image/acme-x40/acme-x40-photo-42";
  for (const product of [
    { ...comparisonFixture, imageUrl: null, offers: [freshPrice] },
    { ...comparisonFixture, imageUrl: icecatPath, icecatAttribution: ["Database Right data-sheet 2026 Icecat. All rights reserved."], offers: [freshPrice] },
    { ...comparisonFixture, imageUrl: "javascript:alert(1)", offers: [freshPrice] },
    { ...comparisonFixture, offers: [] },
  ]) {
    const html = buildComparisonPageHtml(product, "acme-x40");
    const schema = comparisonJsonLd(html);
    assert.equal(schema["@type"], "WebPage");
    assert.equal(schema.offers, undefined);
    assert.doesNotMatch(html, /property="product:price:amount"/);
    assert.doesNotMatch(html, /name="robots"[^>]*noindex/);
    if (product.imageUrl === icecatPath) {
      assert.match(html, /acme-x40-photo-42/);
      assert.doesNotMatch(html, /property="og:image"[^>]*icecat-image/);
      assert.equal(schema.image, undefined);
    }
  }
});

test("uncertain or stale cheaper prices remain visible but are not advertised to Google", () => {
  for (const badOffer of [
    { sellerName: "Blocked seller", price: 10000, priceRefreshStatus: "BLOCKED" },
    { sellerName: "Changed listing", price: 10000, priceRefreshStatus: "UNVERIFIED" },
    { sellerName: "Unsupported source", price: 10000, priceRefreshStatus: "UNSUPPORTED" },
    { sellerName: "Old check", price: 10000, priceRefreshStatus: "VERIFIED", priceCheckedAt: new Date(Date.now() - 8 * 86400000).toISOString() },
    { sellerName: "Future check", price: 10000, priceRefreshStatus: "VERIFIED", priceCheckedAt: new Date(Date.now() + 86400000).toISOString() },
  ]) {
    const html = buildComparisonPageHtml({ ...comparisonFixture, offers: [freshPrice, badOffer] }, "acme-x40");
    assert.equal(comparisonJsonLd(html)["@type"], "WebPage");
    assert.match(html, /KES 10,000/);
    assert.doesNotMatch(html, /<title>[^<]*From KES/);
    assert.doesNotMatch(html, /property="product:price:amount"/);
  }
});

test("comparison sitemap returns retryable no-store errors for upstream failure, not a partial 200", async () => {
  const url = "https://store254.co.ke/sitemap.xml";
  for (const fetchApi of [
    async () => new Response("database exhausted", { status: 500 }),
    async () => { throw new Error("service unavailable"); },
    async () => Response.json({ success: false, data: [] }),
    async () => new Response("{broken"),
    async () => Response.json({ success: true, data: { not: "an array" } }),
    async () => Response.json({ success: true, data: [{ slug: 12 }] }),
  ]) {
    const response = await worker.fetch(new Request(url), { API: { fetch: fetchApi }, ASSETS: { fetch: () => { throw new Error("unexpected asset call"); } } } as any);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("retry-after"), "60");
    assert.doesNotMatch(await response.text(), /<urlset/);
  }
});

test("comparison sitemap uses real product URLs/lastmod and permits genuine empty catalogue", async () => {
  const url = "https://store254.co.ke/sitemap.xml";
  for (const products of [
    [{ slug: "acme-x40", updatedAt: "2026-12-25T13:00:00Z" }, { slug: "other-item", updatedAt: "unknown" }],
    [],
  ]) {
    const env = { API: { fetch: async () => Response.json({ success: true, data: products }) }, ASSETS: { fetch: () => { throw new Error("unexpected asset call"); } } } as any;
    const response = await worker.fetch(new Request(url), env);
    assert.equal(response.status, 200);
    const xml = await response.text();
    assert.match(xml, /<loc>https:\/\/store254\.co\.ke\/<\/loc>/);
    if (products.length) {
      assert.match(xml, /<loc>https:\/\/store254\.co\.ke\/compare\/acme-x40<\/loc>\s*<lastmod>2026-12-25<\/lastmod>/);
      assert.doesNotMatch(xml, /<loc>https:\/\/store254\.co\.ke\/compare\/other-item<\/loc>\s*<lastmod>/);
    }
    const head = await worker.fetch(new Request(url, { method: "HEAD" }), env);
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
  }
});

test("public comparison entrypoint renders product-specific image metadata without an own-store sale", async () => {
  const env = { API: { fetch: async () => Response.json({ success: true, data: { ...comparisonFixture, offers: [freshPrice] } }) },
    ASSETS: { fetch: () => { throw new Error("unexpected asset call"); } } } as any;
  const response = await worker.fetch(new Request("https://store254.co.ke/compare/acme-x40"), env);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.equal(comparisonJsonLd(html).offers["@type"], "AggregateOffer");
  assert.match(html, /<title>Acme X40 40-inch Smart TV \(From KES 20,000\)/);
  assert.match(html, /<link rel="canonical" href="https:\/\/store254\.co\.ke\/compare\/acme-x40">/);
});

test("recent reviewed offers with unsupported automatic parsers retain a listed price, not a stock claim", () => {
  const offer = { ...freshPrice, priceRefreshStatus: "UNSUPPORTED", priceCheckedAt: null, createdAt: new Date().toISOString() };
  const schema = comparisonJsonLd(buildComparisonPageHtml({ ...comparisonFixture, offers: [offer] }, "acme-x40"));
  assert.equal(schema.offers.lowPrice, 20000);
  assert.equal(schema.offers.availability, undefined);
  const expired = { ...offer, createdAt: new Date(Date.now() - 8 * 86400000).toISOString(), priceRefreshAttemptedAt: new Date().toISOString() };
  assert.equal(comparisonJsonLd(buildComparisonPageHtml({ ...comparisonFixture, offers: [expired] }, "acme-x40"))["@type"], "WebPage");
});

test("long product result titles retain the exact model and listed price rather than generic copy", () => {
  const model = "X40-UK(E)-2026";
  const title = "Acme 40-inch Smart TV Full High Definition HDR Screen with Smart Applications Wireless Casting and Digital Broadcast " + model;
  const html = buildComparisonPageHtml({ ...comparisonFixture, title, model, offers: [freshPrice] }, "acme-x40");
  const searchTitle = html.match(/<title>([^<]*)<\/title>/)?.[1] || "";
  assert.ok(searchTitle.includes(model));
  assert.match(searchTitle, /From KES 20,000/);
  assert.match(searchTitle, /Smart TV|40-inch/);
  assert.equal(comparisonJsonLd(html).model, model);
});

test("image sitemap associates hosted photos with their exact product URL and excludes restricted/foreign photos", async () => {
  const products = [
    {
      slug: "acme-x40",
      imageUrls: JSON.stringify([
        "/api/media/platform/acme-x40.webp?width=500&height=500",
        "/api/platform/comparisons/icecat-image/acme-x40/acme-x40-photo-42",
        "https://store254.co.ke/api/platform/comparisons/icecat-image/acme-x40/acme-x40-photo-42",
        "https://foreign.example/product.webp",
      ]),
    },
    { slug: "other-product", imageUrl: "/api/media/platform/other.webp" },
    { slug: 12 }, // malformed row must not hide valid entries
    { slug: "unsafe/bad" },
  ];
  const response = await worker.fetch(new Request("https://store254.co.ke/sitemap.xml"), {
    API: { fetch: async () => Response.json({ success: true, data: products }) },
    ASSETS: { fetch: () => { throw new Error("unexpected asset call"); } },
  } as any);
  assert.equal(response.status, 200);
  const xml = await response.text();
  assert.match(xml, /xmlns:image="http:\/\/www\.google\.com\/schemas\/sitemap-image\/1\.1"/);
  assert.match(xml, /<loc>https:\/\/store254\.co\.ke\/compare\/acme-x40<\/loc>[\s\S]*?<image:loc>https:\/\/store254\.co\.ke\/api\/media\/platform\/acme-x40\.webp\?width=500&amp;height=500<\/image:loc>[\s\S]*?<\/url>/);
  assert.match(xml, /<loc>https:\/\/store254\.co\.ke\/compare\/other-product<\/loc>[\s\S]*?<image:loc>https:\/\/store254\.co\.ke\/api\/media\/platform\/other\.webp<\/image:loc>[\s\S]*?<\/url>/);
  assert.doesNotMatch(xml, /icecat-image|foreign\.example|compare\/12<|unsafe\/bad/);
});
