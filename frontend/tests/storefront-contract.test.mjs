import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("storefront uses one layout and lets owners choose an accent colour", async () => {
  const [admin, design, runtime, stylesheet] = await Promise.all([
    read("../admin.html"),
    read("../scripts/admin/design.js"),
    read("../scripts/storefront/core.js"),
    read("../styles/storefront-default.css"),
  ]);
  assert.match(admin, /id="settings-primary-color"/);
  assert.match(admin, /value="#2563eb">Ocean blue/);
  assert.doesNotMatch(admin, /template|theme picker/i);
  assert.match(design, /primaryColor:/);
  assert.match(runtime, /styles\/storefront-default\.css/);
  assert.match(stylesheet, /var\(--store-primary\)/);
  assert.match(stylesheet, /backdrop-filter:\s*blur/);
  assert.doesNotMatch(stylesheet, /data-storefront-template/);
});

test("storefront keeps responsive, contrast, keyboard-focus and reduced-motion guardrails", async () => {
  const quality = await read("../styles/storefront-quality.css");
  assert.match(quality, /@media\s*\(max-width:\s*767px\)/);
  assert.match(quality, /text-shadow:\s*none/);
  assert.match(quality, /:focus-within/);
  assert.match(quality, /\.store-banner\.has-banner-image \.storefront-primary-cta[\s\S]*?color:\s*var\(--store-ink/);
  assert.match(quality, /prefers-reduced-motion:\s*reduce/);
});

test("marketplace landing remains mobile-safe without a theme gallery", async () => {
  const [home, html, drawers] = await Promise.all([
    read("../styles/platform-home.css"),
    read("../index.html"),
    read("../styles/base/drawers-modals.css"),
  ]);
  assert.match(html, /styles\/platform-home\.css/);
  assert.match(html, /mobile-bottom-nav[^>]*md:hidden/);
  assert.match(drawers, /\.mobile-bottom-nav,\s*#mobile-bottom-nav\s*\{\s*display:\s*none\s*!important;/);
  assert.match(drawers, /@media\s*\(max-width:\s*767px\)[\s\S]*?\.mobile-bottom-nav/);
  assert.match(home, /html:not\(\[data-storefront="true"\]\)\s*\.mobile-bottom-nav[\s\S]*?display:\s*none\s*!important;/);
  assert.match(home, /html:not\(\[data-storefront="true"\]\)\s*#desktop-search[\s\S]*?display:\s*none\s*!important;/);
  assert.match(home, /\.platform-stores-grid[\s\S]*?grid-template-columns:\s*repeat\(4/);
  assert.doesNotMatch(html, /template-gallery|Seller themes/);
  assert.match(home, /@media\s*\(max-width:\s*640px\)/);
});

test("store onboarding uses live County and Town/Shopping Centre search with linked constituency", async () => {
  const [html, onboardingJs] = await Promise.all([
    read("../index.html"),
    read("../scripts/storefront/onboarding.js"),
  ]);
  assert.match(html, /id="onboard-county-search"/);
  assert.match(html, /id="onboard-location-search"/);
  assert.match(html, /id="onboard-selected-location-card"/);
  assert.match(html, /id="onboard-nearby-preview"/);
  assert.match(onboardingJs, /\/api\/platform\/locations\/counties/);
  assert.match(onboardingJs, /\/api\/platform\/locations\/towns\?countyId=/);
  assert.match(onboardingJs, /\/api\/platform\/locations\/google-autocomplete/);
  assert.match(onboardingJs, /constituencyName/);
});

test("platform homepage renders Kenya coverage & smart network metrics", async () => {
  const [html, homeCss, platformJs] = await Promise.all([
    read("../index.html"),
    read("../styles/platform-home.css"),
    read("../scripts/storefront/platform.js"),
  ]);
  assert.match(html, /id="platform-coverage-hero"/);
  assert.doesNotMatch(html, /id="platform-kenya-metrics"/);
  assert.match(html, /id="metric-kenya-locations"/);
  assert.match(html, /id="metric-kenya-neighbors"/);
  assert.match(homeCss, /\.platform-coverage-mini-hero/);
  assert.match(platformJs, /\/api\/platform\/locations\/stats/);
});

test("platform homepage exposes progressive ripple product search with location picker", async () => {
  const [html, homeCss, searchJs] = await Promise.all([
    read("../index.html"),
    read("../styles/platform-home.css"),
    read("../scripts/storefront/marketplace-search.js"),
  ]);
  assert.match(html, /id="platform-ripple-search-section"/);
  assert.match(html, /id="marketplace-product-query"/);
  assert.match(html, /id="marketplace-ripple-trail"/);
  assert.match(homeCss, /\.platform-ripple-search-band/);
  assert.match(searchJs, /\/api\/platform\/search\/products/);
  assert.match(searchJs, /\/api\/platform\/search\/suggest/);
  assert.doesNotMatch(searchJs, /selectMarketplaceBuyerLocation\(\$\{inlineJs\(/);
  assert.match(searchJs, /Product not found/i);
  assert.match(searchJs, /add more products and stores/i);
});

test("store onboarding supports expanded Kenyan and international business types", async () => {
  const [html, superAdmin, seo] = await Promise.all([
    read("../index.html"),
    read("../super-admin.html"),
    read("../src/seo.ts"),
  ]);
  for (const type of ["FASHION", "BEAUTY", "FOOD_BEVERAGE", "PHARMACY_HEALTH", "AGRICULTURE", "AUTOMOTIVE", "REAL_ESTATE", "BUILDING_HARDWARE", "WHOLESALE_B2B", "LOGISTICS_DELIVERY"]) {
    assert.match(html, new RegExp(`value="${type}"`));
    assert.match(superAdmin, new RegExp(`value="${type}"`));
    assert.match(seo, new RegExp(`enumType:\\s*"${type}"`));
  }
});

test("buyer-first platform homepage supports Google invite, location selector, and zero-hop checkout", async () => {
  const [html, cartJs] = await Promise.all([
    read("../index.html"),
    read("../scripts/storefront/marketplace-cart.js"),
  ]);
  for (const id of [
    "buyer-welcome-modal",
    "marketplace-item-modal",
    "marketplace-cart-drawer",
    "marketplace-checkout-modal",
    "marketplace-orders-modal",
  ]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /placeholder="Search for anything\.\.\."/);
  assert.match(html, /scripts\/storefront\/marketplace-cart\.js/);
  assert.ok(
    html.indexOf('id="platform-ripple-search-section"') < html.indexOf('class="platform-intro"'),
    "Expected buyer ripple discovery to appear before seller hero intro"
  );
  assert.match(html, /id="platform-mobile-bottom-nav"/);
  assert.match(cartJs, /\/api\/platform\/me/);
  assert.match(cartJs, /\/api\/platform\/marketplace\/checkout/);
  assert.match(cartJs, /\/api\/platform\/marketplace\/my-orders/);
  assert.doesNotMatch(cartJs, /openBuyerWelcomeModal\(platformUser \? 2 : 1\)/);
  assert.match(html, /<h1 class="coverage-mini-hero-title">Store254/);
});

test("platform stores directory lives on dedicated /stores route accessible from desktop and mobile menus", async () => {
  const [html, worker] = await Promise.all([
    read("../index.html"),
    read("../src/worker.ts"),
  ]);
  assert.match(html, /data-platform-view/);
  assert.match(html, /<a href="\/stores"[^>]*>[\s\S]*?<span>Stores<\/span>[\s\S]*?<\/a>/);
  assert.match(html, /Every Hustle[\s\S]*?has a home[\s\S]*?here/);
  assert.match(html, /<a href="\/stores"[^>]*><span>Active storefronts<\/span>/);
  assert.doesNotMatch(html, /platform-demo-stores-section|Demo businesses/);
  assert.match(worker, /url\.pathname === "\/stores"/);
  assert.match(worker, /data-platform-view/);
});

test("site is configured as an installable PWA across marketplace, storefronts, and admin", async () => {
  const [html, adminHtml, manifestRaw, swJs, offlineHtml, pwaJs, worker, headers] = await Promise.all([
    read("../index.html"),
    read("../admin.html"),
    read("../manifest.webmanifest"),
    read("../sw.js"),
    read("../offline.html"),
    read("../scripts/storefront/pwa.js"),
    read("../src/worker.ts"),
    read("../_headers"),
  ]);

  const manifest = JSON.parse(manifestRaw);
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.ok(manifest.icons.some((icon) => icon.sizes === "192x192" && icon.src === "/assets/pwa-icon-192.png"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512" && icon.src === "/assets/pwa-icon-512.png"));
  assert.ok(
    manifest.icons.some(
      (icon) => icon.sizes === "512x512" && icon.purpose === "maskable" && icon.src === "/assets/pwa-icon-maskable-512.png"
    )
  );

  for (const page of [html, adminHtml]) {
    assert.match(page, /<link rel="manifest" href="\/manifest\.webmanifest"/);
    assert.match(page, /<link rel="apple-touch-icon"[^>]+href="\/assets\/apple-touch-icon\.png"/);
    assert.match(page, /<meta name="theme-color" content="#0f7a44"/);
    assert.match(page, /<script src="\/scripts\/storefront\/pwa\.js"><\/script>/);
  }

  assert.match(swJs, /CACHE_VERSION/);
  assert.match(swJs, /\/offline\.html/);
  assert.match(swJs, /\/api\//);
  assert.match(swJs, /\/auth\//);
  assert.match(offlineHtml, /You are offline/);
  assert.match(pwaJs, /serviceWorker\.register\("\/sw\.js"/);
  assert.match(pwaJs, /beforeinstallprompt/);
  assert.match(worker, /url\.pathname === "\/sw\.js"/);
  assert.match(worker, /url\.pathname === "\/manifest\.webmanifest"/);
  assert.match(worker, /url\.pathname === "\/offline\.html"/);
  assert.match(headers, /\/sw\.js/);
  assert.match(headers, /Service-Worker-Allowed: \//);

  const iconFiles = [
    "../assets/pwa-icon-192.png",
    "../assets/pwa-icon-512.png",
    "../assets/pwa-icon-maskable-512.png",
    "../assets/apple-touch-icon.png",
  ];
  for (const iconPath of iconFiles) {
    const buf = await readFile(new URL(iconPath, import.meta.url));
    assert.equal(buf[0], 0x89);
    assert.equal(buf[1], 0x50);
    assert.equal(buf[2], 0x4e);
    assert.equal(buf[3], 0x47);
  }
});

test("google login return flow avoids white screen and stuck sign-in modals", async () => {
  const [swJs, platformJs, cartJs, customerJs, storefrontJs, googleCustomerSvc] = await Promise.all([
    read("../sw.js"),
    read("../scripts/storefront/platform.js"),
    read("../scripts/storefront/marketplace-cart.js"),
    read("../scripts/storefront/customer.js"),
    read("../scripts/storefront/storefront.js"),
    read("../../backend/src/services/google-customer-auth.service.ts"),
  ]);

  assert.match(swJs, /url\.searchParams\.has\("_customer_login"\)/);
  assert.match(platformJs, /if\s*\(!loginResult\s*\|\|\s*!state\.activeTenantSlug\)\s*return/);
  assert.match(cartJs, /cache:\s*"no-store"/);
  assert.match(cartJs, /window\.closeBuyerWelcomeModal\(false\)/);
  assert.match(cartJs, /window\.addEventListener\("pageshow"/);
  assert.match(customerJs, /hydrateStorefrontCustomerSession/);
  assert.match(customerJs, /closeShoppingSignInPrompt\(\)/);
  assert.match(storefrontJs, /hydrateStorefrontCustomerSession/);
  assert.doesNotMatch(googleCustomerSvc, /CUSTOMER_ACCOUNT_REQUIRED/);
});

test("user profile displays active store and admin supports password change and staff permissions", async () => {
  const [indexHtml, customerJs, cartJs, adminHtml, designJs, coreJs, authRoutes] = await Promise.all([
    read("../index.html"),
    read("../scripts/storefront/customer.js"),
    read("../scripts/storefront/marketplace-cart.js"),
    read("../admin.html"),
    read("../scripts/admin/design.js"),
    read("../scripts/admin/core.js"),
    read("../../backend/src/modules/auth/auth.routes.ts"),
  ]);

  assert.match(indexHtml, /id="customer-active-store-card"/);
  assert.match(customerJs, /function buildActiveStoreProfileHtml/);
  assert.match(cartJs, /buildActiveStoreProfileHtml\(platformUser\.activeStore/);

  assert.match(adminHtml, /id="settings-password-card"/);
  assert.match(adminHtml, /id="settings-staff-card"/);
  assert.match(adminHtml, /id="staff-account-form"/);
  assert.match(designJs, /async function handleChangeStorePassword/);
  assert.match(designJs, /async function handleCreateStaffAccount/);
  assert.match(coreJs, /function hasAdminPermission/);
  assert.match(coreJs, /function applyRolePermissionsUI/);
  assert.match(authRoutes, /authRouter\.post\(\s*"\/change-password"/);
  assert.match(authRoutes, /authRouter\.get\("\/staff"/);
  assert.match(authRoutes, /authRouter\.post\(\s*"\/staff"/);
});

test("store onboarding requires Google sign-in and locks owner email", async () => {
  const [html, onboardingJs, cartJs, platformRoutes] = await Promise.all([
    read("../index.html"),
    read("../scripts/storefront/onboarding.js"),
    read("../scripts/storefront/marketplace-cart.js"),
    read("../../backend/src/modules/platform/platform.routes.ts"),
  ]);

  assert.match(html, /id="onboard-auth-gate"/);
  assert.match(html, /id="btn-onboard-google-signin"/);
  assert.match(html, /id="onboard-email"[^>]*readonly/);
  assert.match(html, /type="tel"\s+id="onboard-owner-phone"[^>]*name="ownerPhone"[^>]*required/);
  assert.match(onboardingJs, /startOnboardGoogleSignIn/);
  assert.match(onboardingJs, /syncOnboardModalAuthState/);
  assert.match(onboardingJs, /platformUser\.email/);
  assert.match(onboardingJs, /onboard-owner-phone/);
  assert.match(onboardingJs, /ownerPhoneDigits/);
  assert.match(onboardingJs, /\bownerPhone\b/);
  assert.match(cartJs, /store254_reopen_onboard/);
  assert.match(platformRoutes, /GOOGLE_AUTH_REQUIRED/);
  assert.match(platformRoutes, /EMAIL_MISMATCH/);
  assert.doesNotMatch(platformRoutes, /ownerPhone:\s*z\.string\(\)\.optional\(\)/);
  assert.match(platformRoutes, /ownerPhone:\s*z\s*\.string\(/);
});

test("offline fallback renders styled self-contained page with auto-reconnect and pinned stores", async () => {
  const [swJs, offlineHtml, pwaJs] = await Promise.all([
    read("../sw.js"),
    read("../offline.html"),
    read("../scripts/storefront/pwa.js"),
  ]);

  assert.match(swJs, /\/styles\/platform-home\.css/);
  assert.match(swJs, /\/styles\/storefront-default\.css/);
  assert.match(swJs, /\/styles\/storefront-quality\.css/);
  assert.match(swJs, /\/styles\/base\.css/);
  assert.match(swJs, /caches\.match\(OFFLINE_URL\)/);
  assert.match(offlineHtml, /window\.addEventListener\("online"/);
  assert.match(offlineHtml, /id="offline-pinned-stores"/);
  assert.match(pwaJs, /pwa-network-banner/);
});

test("PWA installation installs the main Store254 domain and never installs tenant subdomains", async () => {
  const [pwaJs, worker] = await Promise.all([
    read("../scripts/storefront/pwa.js"),
    read("../src/worker.ts"),
  ]);

  assert.match(pwaJs, /function isTenantSubdomainHost/);
  assert.match(pwaJs, /function getMainPlatformInstallUrl/);
  assert.match(pwaJs, /install_app/);
  assert.match(worker, /link\[rel="manifest"\]/);
  assert.match(worker, /start_url:\s*`\$\{rootOrigin\}\/`/);
});

test("shoppers can subscribe to stores and keep them pinned at the top of Store254", async () => {
  const [html, platformJs, bannerJs, cartJs] = await Promise.all([
    read("../index.html"),
    read("../scripts/storefront/platform.js"),
    read("../scripts/storefront/banner.js"),
    read("../scripts/storefront/marketplace-cart.js"),
  ]);

  assert.match(html, /id="platform-pinned-stores-section"/);
  assert.match(html, /id="stores-directory-pinned-section"/);
  assert.match(html, /id="banner-follow-store-btn"/);
  assert.match(platformJs, /function getFollowedStores/);
  assert.match(platformJs, /function toggleFollowStore/);
  assert.match(platformJs, /function renderPinnedStoresSection/);
  assert.match(bannerJs, /function toggleActiveStoreFollow/);
  assert.match(bannerJs, /syncStorefrontFollowButton/);
  assert.match(cartJs, /qv-follow-btn/);
});

test("terms, copyright reporting, onboarding consent, and Super Admin image takedowns are wired end-to-end", async () => {
  const [indexHtml, superAdminHtml, reportJs, takedownJs, onboardingJs, workerTs] = await Promise.all([
    read("../index.html"),
    read("../super-admin.html"),
    read("../scripts/storefront/copyright-report.js"),
    read("../scripts/admin/super-admin-takedowns.js"),
    read("../scripts/storefront/onboarding.js"),
    read("../src/worker.ts"),
  ]);

  assert.match(indexHtml, /id="copyright-report-modal"/);
  assert.match(indexHtml, /id="onboard-accept-terms"/);
  assert.match(indexHtml, /https:\/\/store254\.co\.ke\/terms/);
  assert.match(indexHtml, /https:\/\/store254\.co\.ke\/privacy/);
  assert.match(onboardingJs, /acceptedTerms:\s*true/);
  assert.match(reportJs, /\/api\/platform\/copyright-reports/);
  assert.match(superAdminHtml, /id="copyright-takedowns"/);
  assert.match(superAdminHtml, /id="direct-takedown-form"/);
  assert.match(takedownJs, /\/copyright-reports/);
  assert.match(takedownJs, /\/media\/takedown/);
  assert.match(workerTs, /buildPlatformTermsHtml/);
  assert.match(workerTs, /buildPlatformPrivacyHtml/);
});

test("Bing verification, Firefox OpenSearch, scrollbar-width, and ?q= search routing are wired", async () => {
  const [indexHtml, workerTs, swJs, searchJs, resetCss] = await Promise.all([
    read("../index.html"),
    read("../src/worker.ts"),
    read("../sw.js"),
    read("../scripts/storefront/marketplace-search.js"),
    read("../styles/base/tokens-reset.css"),
  ]);

  assert.match(indexHtml, /<link rel="search" type="application\/opensearchdescription\+xml"[^>]+href="\/opensearch\.xml"/);
  assert.match(indexHtml, /<link rel="icon" type="image\/x-icon" href="\/favicon\.ico"/);
  assert.match(workerTs, /url\.pathname === "\/BingSiteAuth\.xml"/);
  assert.match(workerTs, /url\.pathname === "\/opensearch\.xml"/);
  assert.match(workerTs, /url\.pathname === "\/favicon\.ico"/);
  assert.match(workerTs, /url\.protocol === "http:" && !hostInfo\.isLocalHost/);
  assert.match(workerTs, /url\.pathname === `\/\$\{INDEXNOW_KEY\}\.txt`/);
  assert.match(swJs, /\/BingSiteAuth\.xml/);
  assert.match(swJs, /\/opensearch\.xml/);
  assert.match(swJs, /\/favicon\.ico/);
  assert.match(searchJs, /new URLSearchParams\(window\.location\.search\)\.get\("q"\)/);
  assert.match(resetCss, /\.scrollbar-none\s*\{[\s\S]*scrollbar-width:\s*none/);
});

test("Boda & Taxi rides modal, Single-Item Quick Sell modal, and entry triggers match JS IDs", async () => {
  const [indexHtml, superAdminHtml, onboardingJs] = await Promise.all([
    read("../index.html"),
    read("../super-admin.html"),
    read("../scripts/storefront/onboarding.js"),
  ]);

  // Entry triggers & onboarding options
  assert.match(indexHtml, /onclick="openRidesModal\('book'\)"/);
  assert.match(indexHtml, /onclick="openSingleItemModal\('post'\)"/);
  assert.match(indexHtml, /id="platform-hero-quick-actions"/);
  assert.match(indexHtml, /id="onboard-portfolio-mode"/);
  assert.match(indexHtml, /value="PORTFOLIO"/);
  assert.match(indexHtml, /value="TRANSPORT_RIDES"/);
  assert.match(superAdminHtml, /value="PORTFOLIO"/);
  assert.match(superAdminHtml, /value="TRANSPORT_RIDES"/);
  assert.match(onboardingJs, /\bportfolioMode\b/);
  assert.match(onboardingJs, /onboard-portfolio-mode/);

  // Required #rides-modal DOM IDs
  const requiredRidesIds = [
    "rides-modal",
    "rides-tab-book",
    "rides-tab-driver",
    "rides-book-panel",
    "rides-driver-panel",
    "rides-map-canvas",
    "rides-nearby-summary",
    "ride-pickup-input",
    "ride-pickup-suggestions",
    "ride-pickup-gps-btn",
    "ride-dropoff-input",
    "ride-dropoff-suggestions",
    "ride-estimate-box",
    "ride-estimate-boda-fare",
    "ride-estimate-taxi-fare",
    "ride-estimate-distance",
    "ride-rider-name",
    "ride-rider-phone",
    "ride-request-btn",
    "ride-live-tracker",
    "ride-status-badge",
    "ride-driver-card",
    "ride-driver-name",
    "ride-driver-vehicle",
    "ride-driver-plate",
    "ride-driver-eta",
    "ride-driver-mpesa",
    "ride-driver-call",
    "ride-driver-whatsapp",
    "ride-cancel-btn",
    "ride-rating-form",
    "ride-rating-score",
    "ride-rating-review",
    "rides-driver-auth-gate",
    "rides-driver-content",
    "rides-driver-online-toggle",
    "rides-driver-online-label",
    "rides-driver-form",
    "driver-full-name",
    "driver-phone",
    "driver-mpesa",
    "driver-vehicle-type",
    "driver-vehicle-model",
    "driver-plate",
    "driver-base-fare",
    "driver-per-km",
    "driver-location-label",
    "driver-gps-btn",
    "rides-driver-active-ride",
    "rides-driver-requests-list",
  ];
  for (const id of requiredRidesIds) {
    assert.ok(indexHtml.includes(`id="${id}"`), `Missing #${id} in index.html`);
  }
  assert.match(indexHtml, /data-ride-vehicle="BODABODA"/);
  assert.match(indexHtml, /data-ride-vehicle="TAXI"/);

  // Required #single-item-modal DOM IDs
  const requiredSingleItemIds = [
    "single-item-modal",
    "single-item-tab-post",
    "single-item-tab-mine",
    "single-item-post-panel",
    "single-item-mine-panel",
    "single-item-auth-gate",
    "single-item-form",
    "single-item-title",
    "single-item-price",
    "single-item-type",
    "single-item-condition",
    "single-item-description",
    "single-item-seller-name",
    "single-item-seller-phone",
    "single-item-seller-whatsapp",
    "single-item-county",
    "single-item-town",
    "single-item-town-results",
    "single-item-selected-loc",
    "single-item-photo-input",
    "single-item-photo-previews",
    "single-item-submit-btn",
    "single-item-feedback",
    "single-item-mine-list",
  ];
  for (const id of requiredSingleItemIds) {
    assert.ok(indexHtml.includes(`id="${id}"`), `Missing #${id} in index.html`);
  }

  // Scripts loaded in order before pwa.js
  const mediaOptIdx = indexHtml.indexOf('/scripts/admin/media-optimizer.js');
  const ridesIdx = indexHtml.indexOf('/scripts/storefront/rides.js');
  const singleIdx = indexHtml.indexOf('/scripts/storefront/single-item-sell.js');
  const pwaIdx = indexHtml.indexOf('/scripts/storefront/pwa.js');
  assert.ok(mediaOptIdx > 0 && ridesIdx > 0 && singleIdx > 0 && pwaIdx > 0);
  assert.ok(mediaOptIdx < singleIdx && ridesIdx < pwaIdx && singleIdx < pwaIdx);
});

test("Portfolio mode hides commerce chrome and enables zero-price project showcase in Storefront & Admin", async () => {
  const [
    coreThemeJs,
    storefrontCss,
    storefrontCatalogJs,
    itemModalJs,
    adminHtml,
    adminDesignJs,
    productEditorJs,
    adminCatalogJs,
  ] = await Promise.all([
    read("../scripts/storefront/core-theme.js"),
    read("../styles/storefront-default.css"),
    read("../scripts/storefront/catalog.js"),
    read("../scripts/storefront/item-modal.js"),
    read("../admin.html"),
    read("../scripts/admin/design.js"),
    read("../scripts/admin/product-editor.js"),
    read("../scripts/admin/catalog.js"),
  ]);

  assert.match(coreThemeJs, /root\.dataset\.portfolioMode/);
  assert.match(storefrontCss, /html\[data-portfolio-mode="true"\]\s+#desktop-cart-btn/);
  assert.match(storefrontCss, /\.product-cart-icon/);

  assert.match(storefrontCatalogJs, /View Project/);
  assert.match(storefrontCatalogJs, /Visit Live Project/);
  assert.match(storefrontCatalogJs, /Inquire \/ Contact/);

  assert.match(itemModalJs, /item-modal-portfolio-actions/);
  assert.match(itemModalJs, /Visit Live Project/);
  assert.match(itemModalJs, /Inquire \/ Contact/);

  assert.match(adminHtml, /id="settings-portfolio-mode"/);
  assert.match(adminHtml, /id="product-portfolio-project"/);
  assert.match(adminHtml, /id="product-project-url"/);
  assert.match(adminDesignJs, /portfolioMode/);
  assert.match(productEditorJs, /syncPortfolioProjectEditorUI/);
  assert.match(adminCatalogJs, /product-project-url/);
  assert.match(adminCatalogJs, /isPortfolioProject/);
});

test("Super Admin displays storefront phone numbers with Call, WhatsApp, and Copy actions", async () => {
  const [superAdminHtml, apiJs, tableJs, takedownsJs, superAdminJs] = await Promise.all([
    read("../super-admin.html"),
    read("../scripts/admin/super-admin-api.js"),
    read("../scripts/admin/super-admin-table.js"),
    read("../scripts/admin/super-admin-takedowns.js"),
    read("../scripts/admin/super-admin.js"),
  ]);

  assert.match(superAdminHtml, /<th>PHONE<\/th>/);
  assert.match(superAdminHtml, /colspan="7"/);
  assert.match(superAdminJs, /colspan="7"/);

  assert.match(apiJs, /sanitizeTelHref/);
  assert.match(apiJs, /buildWhatsappHref/);
  assert.match(apiJs, /resolveStorePhones/);

  assert.match(tableJs, /class="store-phone-pill"/);
  assert.match(tableJs, /data-copy-phone=/);
  assert.match(tableJs, /is-whatsapp/);
  assert.doesNotMatch(tableJs, /ownerMeta[\s\S]*?\.slice\(0,\s*2\)/);
  assert.match(tableJs, /Call \$\{escapeHtml\(phoneInfo\.primaryPhone\)\}/);
  assert.match(tableJs, /Message on WhatsApp/);

  assert.match(takedownsJs, /resolveStorePhones\(/);
  assert.match(takedownsJs, /Store Phone:/);
});

test("Boda/Taxi live street map, store exact pinning, and Find Store automatic pathfinder are wired", async () => {
  const [
    workerTs,
    headersFile,
    indexHtml,
    adminHtml,
    liveMapJs,
    storeFinderJs,
    ridesJs,
    designJs,
    bannerJs,
    platformJs,
    cartJs,
  ] = await Promise.all([
    read("../src/worker.ts"),
    read("../_headers"),
    read("../index.html"),
    read("../admin.html"),
    read("../scripts/shared/live-map.js"),
    read("../scripts/storefront/store-finder.js"),
    read("../scripts/storefront/rides.js"),
    read("../scripts/admin/design.js"),
    read("../scripts/storefront/banner.js"),
    read("../scripts/storefront/platform.js"),
    read("../scripts/storefront/marketplace-cart.js"),
  ]);

  assert.match(workerTs, /style-src[^"]*https:\/\/unpkg\.com/);
  assert.match(workerTs, /connect-src 'self'/);
  assert.match(headersFile, /style-src[^;]*https:\/\/unpkg\.com/);
  assert.match(headersFile, /connect-src 'self'/);

  assert.match(indexHtml, /unpkg\.com\/leaflet@1\.9\.4\/dist\/leaflet\.css/);
  assert.match(indexHtml, /unpkg\.com\/leaflet@1\.9\.4\/dist\/leaflet\.js/);
  assert.match(indexHtml, /\/scripts\/shared\/live-map\.js/);
  assert.match(indexHtml, /\/scripts\/storefront\/store-finder\.js/);
  assert.match(adminHtml, /unpkg\.com\/leaflet@1\.9\.4\/dist\/leaflet\.css/);
  assert.match(adminHtml, /\/scripts\/shared\/live-map\.js/);

  for (const id of [
    "rides-live-map",
    "ride-map-mode-pickup",
    "ride-map-mode-dropoff",
    "ride-swap-btn",
    "ride-map-recenter-btn",
    "rides-route-pill",
    "rides-driver-map",
    "banner-find-store-btn",
    "store-finder-modal",
    "store-finder-map",
    "store-finder-mode-driving",
    "store-finder-mode-walking",
    "store-finder-gps-btn",
    "store-finder-follow-btn",
    "store-finder-origin-input",
    "store-finder-summary",
    "store-finder-steps",
    "store-finder-ride-btn",
    "store-finder-gmaps-link",
  ]) {
    assert.ok(indexHtml.includes(`id="${id}"`), `Missing #${id} in index.html`);
  }

  for (const id of [
    "settings-pin-search",
    "settings-pin-gps-btn",
    "settings-pin-clear-btn",
    "settings-location-map",
    "settings-pin-status",
    "settings-pin-note",
  ]) {
    assert.ok(adminHtml.includes(`id="${id}"`), `Missing #${id} in admin.html`);
  }

  assert.match(liveMapJs, /\/api\/platform\/locations\/route/);
  assert.match(liveMapJs, /window\.Store254Map\s*=/);
  assert.match(
    liveMapJs,
    /https:\/\/basemaps\.cartocdn\.com\/rastertiles\/voyager\/\{z\}\/\{x\}\/\{y\}\{r\}\.png\?key=/
  );
  assert.doesNotMatch(liveMapJs, /\{s\}\.basemaps\.cartocdn\.com/);
  assert.match(liveMapJs, /openstreetmap\.org\/copyright/);
  assert.match(liveMapJs, /carto\.com\/attributions/);
  assert.match(storeFinderJs, /window\.openStoreFinder\s*=/);
  assert.match(storeFinderJs, /window\.openRidesModal\(/);
  assert.match(ridesJs, /window\.Store254Map/);
  assert.match(ridesJs, /setRidePinMode/);
  assert.match(ridesJs, /swapRideEndpoints/);
  assert.match(designJs, /refreshAdminLocationMap/);
  assert.match(designJs, /exactLocation/);
  assert.match(bannerJs, /banner-find-store-btn/);
  assert.match(platformJs, /data-platform-action="find-store"/);
  assert.match(cartJs, /data-mp-cart-action="find-store"/);
});

test("Real Estate template lives in templates/ folder, offers all 9 Store254 colours, and wires pre-start questions", async () => {
  const [
    registryJs,
    paletteJs,
    mockDataJs,
    templateJs,
    previewHtml,
    indexHtml,
    onboardingJs,
    storefrontJs,
    adminHtml,
  ] = await Promise.all([
    read("../templates/registry.js"),
    read("../templates/real-estate/theme-palette.js"),
    read("../templates/real-estate/mock-data.js"),
    read("../templates/real-estate/template.js"),
    read("../templates/real-estate/index.html"),
    read("../index.html"),
    read("../scripts/storefront/onboarding.js"),
    read("../scripts/storefront/storefront.js"),
    read("../admin.html"),
  ]);

  assert.match(registryJs, /"real-estate"/);
  for (const hex of ["#2563eb", "#0284c7", "#16805a", "#0d9488", "#8b3fa5", "#4f46e5", "#9a3412", "#d97706", "#0f172a"]) {
    assert.match(paletteJs, new RegExp(hex, "i"));
    assert.match(indexHtml, new RegExp(`value="${hex}"`, "i"));
    assert.match(previewHtml, new RegExp(`value="${hex}"`, "i"));
  }

  assert.match(mockDataJs, /DEMO_PROPERTY_LISTINGS/);
  assert.match(mockDataJs, /buildAgencyConfigFromTenant/);
  assert.match(templateJs, /class RealEstateStorefrontApp/);
  assert.doesNotMatch(templateJs, /re-calc-dep/);
  assert.match(templateJs, /Deposit Amount/);
  assert.match(templateJs, /Max Installments/);
  assert.match(templateJs, /How to Buy Land With Us/);

  assert.match(indexHtml, /id="onboard-real-estate-setup"/);
  assert.match(indexHtml, /id="real-estate-template-mount"/);
  assert.match(indexHtml, /id="site-header"/);
  assert.match(indexHtml, /data-active-template="real-estate"/);
  assert.match(indexHtml, /html:not\(\[data-storefront="true"\]\) #storefront-loading-screen/);
  assert.match(onboardingJs, /re-prop-type/);
  assert.match(onboardingJs, /templateConfig:\s*realEstateConfig/);
  assert.match(storefrontJs, /mountRealEstateTemplateIfActive/);
  assert.match(adminHtml, /id="settings-real-estate-card"/);
  assert.doesNotMatch(adminHtml, /template|theme picker/i);

  const [reAdminJs, reAdminCss, adminCoreJs] = await Promise.all([
    read("../templates/real-estate/admin.js"),
    read("../templates/real-estate/admin.css"),
    read("../scripts/admin/core.js"),
  ]);
  assert.match(reAdminJs, /Store254RealEstateAdmin/);
  assert.match(reAdminJs, /Rentals, Sales & Land/);
  assert.match(reAdminJs, /Site Visits &amp; Leads/);
  assert.match(reAdminCss, /data-admin-workspace="real-estate"/);
  assert.match(adminCoreJs, /\/templates\/real-estate\/admin\.html/);
});

test("Dedicated Rentals template separates Residential/Commercial rentals from Sales and Land workflows", async () => {
  const [
    registryJs,
    rentalsDataJs,
    rentalsTplJs,
    rentalsAdminJs,
    rentalsAdminCss,
    rentalsPreviewHtml,
    reAdminJs,
    reTplJs,
    adminCoreJs,
    adminHtml,
    indexHtml,
  ] = await Promise.all([
    read("../templates/registry.js"),
    read("../templates/rentals/mock-data.js"),
    read("../templates/rentals/template.js"),
    read("../templates/rentals/admin.js"),
    read("../templates/rentals/admin.css"),
    read("../templates/rentals/index.html"),
    read("../templates/real-estate/admin.js"),
    read("../templates/real-estate/template.js"),
    read("../scripts/admin/core.js"),
    read("../admin.html"),
    read("../index.html"),
  ]);

  assert.match(registryJs, /"rentals"/);
  assert.match(indexHtml, /Real Estates, Plots &amp; Rentals/);
  assert.match(indexHtml, /name="onboard-re-mode"/);
  assert.match(indexHtml, /data-active-template="rentals"/);

  for (const unit of [
    "single-room-shared",
    "single-room-ensuite",
    "double-room",
    "bedsitter",
    "1br",
    "4br-plus",
    "shop-stall-kiosk",
    "office-suite",
    "warehouse-godown",
    "workshop-industrial",
    "eatery-hall-showroom",
  ]) {
    assert.match(rentalsDataJs, new RegExp(unit));
  }

  assert.match(rentalsDataJs, /Prepaid Electricity Tokens/);
  assert.match(rentalsDataJs, /vacant-now/);
  assert.match(rentalsTplJs, /class Store254RentalsApp/);
  assert.match(rentalsAdminJs, /Store254RentalsAdmin/);
  assert.match(rentalsAdminJs, /rental-deposit-structure/);
  assert.match(rentalsAdminJs, /rental-availability/);
  assert.match(rentalsAdminCss, /data-admin-workspace="rentals"/);
  assert.match(rentalsPreviewHtml, /Store254RentalsApp/);

  assert.match(rentalsTplJs, /Monthly Rent/);
  assert.doesNotMatch(reTplJs, /Monthly Rent &amp; Move-In Terms/);
  assert.doesNotMatch(reTplJs, /id:\s*"rent"/);
  assert.doesNotMatch(reTplJs, /id="re-type-select"/);
  assert.doesNotMatch(reTplJs, /id="re-lead-type"/);
  assert.match(reTplJs, /re-filter-house-type/);
  assert.match(reTplJs, /re-filter-size/);
  assert.match(reTplJs, /re-filter-location/);
  assert.match(reTplJs, /re-filter-amenity/);
  assert.doesNotMatch(reTplJs, /re-filter-title/);
  assert.match(reTplJs, /Houses &amp; Apartments|Houses & Apartments/);
  assert.doesNotMatch(reTplJs, /id="re-mode-switcher"/);
  assert.doesNotMatch(reTplJs, /label:\s*"All Properties"/);
  assert.doesNotMatch(reTplJs, /re-hero-kicker/);

  const [
    reAdminStandaloneHtml,
    reAdminStandaloneJs,
    reAdminCss,
    reStorefrontHtml,
    rentalsAdminStandaloneHtml,
    rentalsAdminStandaloneJs,
    rentalsStorefrontHtml,
    workerTs,
  ] = await Promise.all([
    read("../templates/real-estate/admin.html"),
    read("../templates/real-estate/admin-standalone.js"),
    read("../templates/real-estate/admin.css"),
    read("../templates/real-estate/storefront.html"),
    read("../templates/rentals/admin.html"),
    read("../templates/rentals/admin-standalone.js"),
    read("../templates/rentals/storefront.html"),
    read("../src/worker.ts"),
  ]);

  assert.doesNotMatch(reAdminCss, /#nav-settings|#page-settings/);

  assert.doesNotMatch(reAdminStandaloneHtml, /Rentals \(Res &amp; Comm\)/);
  assert.doesNotMatch(reAdminStandaloneHtml, /header-add-rental/);
  assert.doesNotMatch(reAdminStandaloneJs, /Store254RentalsAdmin/);
  assert.doesNotMatch(reAdminStandaloneHtml, /<select[^>]*id="re-prop-category"/);
  assert.match(reAdminStandaloneHtml, /id="re-prop-house-type"/);
  assert.match(reAdminStandaloneHtml, /id="re-prop-plot-size"/);
  assert.doesNotMatch(reAdminStandaloneHtml, /id="re-prop-acres"/);
  assert.match(reAdminStandaloneHtml, /id="re-prop-custom-amenity"/);
  assert.doesNotMatch(reAdminStandaloneHtml, /id="re-hero-badge-input"/);
  assert.match(reAdminStandaloneHtml, /id="re-hero-tagline-input"/);
  assert.match(reAdminStandaloneHtml, /id="re-hero-desc-input"/);
  assert.match(reAdminStandaloneHtml, /id="nav-settings"/);
  assert.match(reAdminStandaloneHtml, /id="page-settings"/);
  assert.match(reAdminStandaloneHtml, /id="re-set-banner-upload"/);
  assert.match(reAdminStandaloneHtml, /id="re-set-phone"/);
  assert.match(reAdminStandaloneHtml, /id="re-set-whatsapp"/);
  assert.match(reAdminStandaloneJs, /re-settings-form/);

  // Real Estate & Rentals admins remove M-Pesa/Payments completely
  for (const [label, html] of [
    ["real-estate/admin.html", reAdminStandaloneHtml],
    ["rentals/admin.html", rentalsAdminStandaloneHtml],
  ]) {
    assert.doesNotMatch(html, /id="nav-payments"/, `${label} must not include nav-payments`);
    assert.doesNotMatch(html, /id="page-payments"/, `${label} must not include page-payments`);
    assert.doesNotMatch(html, /M-Pesa/i, `${label} must not include M-Pesa`);
  }
  assert.doesNotMatch(rentalsAdminStandaloneHtml, /id="nav-settings"/);
  assert.doesNotMatch(rentalsAdminStandaloneHtml, /id="page-settings"/);

  // Completely independent Storefront shells without default retail chrome or loading overlay
  for (const [label, html] of [
    ["real-estate/storefront.html", reStorefrontHtml],
    ["rentals/storefront.html", rentalsStorefrontHtml],
  ]) {
    assert.doesNotMatch(html, /id="site-header"/, `${label} must not include retail header`);
    assert.doesNotMatch(html, /id="storefront-view"/, `${label} must not include retail catalog shell`);
    assert.doesNotMatch(html, /id="storefront-loading-screen"/, `${label} must not include default loading screen`);
    assert.doesNotMatch(html, /id="cart-drawer"/, `${label} must not include retail cart drawer`);
  }

  assert.match(reAdminStandaloneJs, /SALE_PROPERTIES/);
  assert.match(reAdminStandaloneJs, /LAND_PLOTS/);
  assert.match(reAdminStandaloneJs, /openCreator/);
  assert.match(rentalsAdminStandaloneJs, /renderRentalsWorkspaceHost/);
  assert.match(workerTs, /\/templates\/real-estate\/admin\.html/);
  assert.match(workerTs, /\/templates\/rentals\/admin\.html/);
  assert.match(workerTs, /\/templates\/real-estate\/storefront\.html/);
  assert.match(workerTs, /\/templates\/rentals\/storefront\.html/);
});
