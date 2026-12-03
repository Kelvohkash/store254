function ensureStylesheetLoaded(href, id) {
  if (document.getElementById(id)) return Promise.resolve();
  return new Promise((resolve) => {
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = href;
    link.onload = resolve;
    link.onerror = resolve;
    document.head.appendChild(link);
  });
}

function ensureScriptLoaded(src) {
  if (document.querySelector(`script[data-template-src="${src}"]`)) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = src;
    script.dataset.templateSrc = src;
    script.onload = resolve;
    script.onerror = resolve;
    document.body.appendChild(script);
  });
}

async function mountRealEstateTemplateIfActive(tenant) {
  const tplMeta = window.Store254Templates?.resolveForTenant?.(tenant);
  const isRentalsOnly =
    tplMeta?.id === "rentals" ||
    tenant?.settings?.templateId === "rentals" ||
    tenant?.businessType === "RENTALS";
  const isRealEstate =
    !isRentalsOnly &&
    (tplMeta?.id === "real-estate" ||
      tenant?.businessType === "REAL_ESTATE" ||
      tenant?.settings?.templateId === "real-estate");

  const mountEl = document.getElementById("real-estate-template-mount");
  if ((!isRentalsOnly && !isRealEstate) || !mountEl) {
    mountEl?.classList.add("hidden");
    return false;
  }

  if (isRentalsOnly) {
    await ensureStylesheetLoaded("/templates/rentals/styles.css?v=20261203b", "rentals-template-styles");
    await ensureScriptLoaded("/templates/real-estate/theme-palette.js?v=20261203b");
    await ensureScriptLoaded("/templates/rentals/mock-data.js?v=20261203b");
    await ensureScriptLoaded("/templates/rentals/template.js?v=20261203b");
    if (!window.Store254RentalsData || !window.Store254RentalsApp) return false;

    document.documentElement.setAttribute("data-active-template", "rentals");
    document.getElementById("site-header")?.classList.add("hidden");
    document.getElementById("store-info-banner")?.classList.add("hidden");
    document.getElementById("storefront-view")?.classList.add("hidden");
    document.getElementById("whatsapp-quick-contact")?.classList.add("hidden");
    document.querySelector(".mobile-bottom-nav")?.classList.add("hidden");
    document.getElementById("site-footer")?.classList.add("hidden");
    document.getElementById("cart-drawer")?.classList.add("hidden");
    document.getElementById("orders-drawer")?.classList.add("hidden");

    const rentalsAgency = {
      id: tenant.id,
      name: tenant.name || "Rentals Portal",
      tagline: tenant.settings?.tagline || "Verified Residential & Commercial Rentals Across Kenya",
      description: tenant.settings?.description || "Browse vacant rooms, bedsitters, apartments, shops, offices, and godowns.",
      theme: { primary: tenant.settings?.primaryColor || "#0d9488", secondary: "#134e4a", accent: "#14b8a6" },
      contact: {
        phone: tenant.settings?.phone || "",
        whatsapp: tenant.settings?.whatsappNumber || tenant.settings?.phone || "",
        email: tenant.settings?.contactEmail || "",
        office: tenant.locationName || tenant.settings?.address || "",
      },
    };
    const rentalListings = window.Store254RentalsData.mapStoreItemsToRentals(state.items || [], rentalsAgency);
    mountEl.classList.remove("hidden");
    const app = new window.Store254RentalsApp({
      mountEl,
      agency: rentalsAgency,
      listings: rentalListings,
      isPreview: false,
      apiSubmitInquiry: async (payload) => {
        const res = await apiFetch("/api/store/inquiries", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        if (res.ok && res.data?.success) {
          return { ok: true, message: res.data.message || "Viewing request sent! We will contact you shortly." };
        }
        return {
          ok: false,
          message: res.data?.error?.message || "Could not submit your request. Please try again or call us directly.",
        };
      },
    });
    app.render();
    window.activeRentalsStorefrontApp = app;
    if (state.initialItemSlug && typeof app.openDetailModal === "function") {
      const targetSlug = state.initialItemSlug;
      state.initialItemSlug = "";
      app.openDetailModal(targetSlug);
    }
    return true;
  }

  await ensureStylesheetLoaded("/templates/real-estate/styles.css?v=20261203b", "re-template-styles");
  await ensureScriptLoaded("/templates/real-estate/theme-palette.js?v=20261203b");
  await ensureScriptLoaded("/templates/real-estate/mock-data.js?v=20261203b");
  await ensureScriptLoaded("/templates/real-estate/template.js?v=20261203b");

  if (!window.Store254RealEstateData || !window.Store254RealEstateApp) {
    return false;
  }

  // Hide generic e-commerce storefront shell so the Real Estate template owns the canvas cleanly
  document.documentElement.setAttribute("data-active-template", "real-estate");
  document.getElementById("site-header")?.classList.add("hidden");
  document.getElementById("store-info-banner")?.classList.add("hidden");
  document.getElementById("storefront-view")?.classList.add("hidden");
  document.getElementById("whatsapp-quick-contact")?.classList.add("hidden");
  document.querySelector(".mobile-bottom-nav")?.classList.add("hidden");
  document.getElementById("site-footer")?.classList.add("hidden");
  document.getElementById("cart-drawer")?.classList.add("hidden");
  document.getElementById("orders-drawer")?.classList.add("hidden");

  const agency = window.Store254RealEstateData.buildAgencyConfigFromTenant(tenant);
  const listings = window.Store254RealEstateData.mapStoreItemsToListings(
    state.items || [],
    state.categories || [],
    agency
  );

  mountEl.classList.remove("hidden");
  const app = new window.Store254RealEstateApp({
    mountEl,
    agency,
    listings,
    isPreview: false,
    apiSubmitInquiry: async (payload) => {
      const res = await apiFetch("/api/store/inquiries", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (res.ok && res.data?.success) {
        return { ok: true, message: res.data.message || "Request sent! Our team will contact you shortly." };
      }
      return {
        ok: false,
        message: res.data?.error?.message || "Could not submit your request. Please try again or call us directly.",
      };
    },
  });
  app.render();
  window.activeRealEstateStorefrontApp = app;

  if (state.initialItemSlug) {
    const targetSlug = state.initialItemSlug;
    state.initialItemSlug = "";
    app.openPropertyDetail(targetSlug);
  }
  return true;
}

// Store / Tenant Loading
async function loadStoreProfile() {
  const storeInfoBanner = document.getElementById("store-info-banner");

  if (!state.activeTenantSlug) {
    // Root Platform Mode (store254.co.ke)
    document.documentElement.removeAttribute("data-storefront");
    document.documentElement.removeAttribute("data-product-image-ratio");
    document.documentElement.removeAttribute("data-card-density");
    document.documentElement.removeAttribute("data-heading-font");
    document.documentElement.removeAttribute("data-hero-style");
    document.documentElement.removeAttribute("data-hero-focal-point");
    document.documentElement.removeAttribute("data-header-variant");
    document.documentElement.removeAttribute("data-product-card-style");
    document.documentElement.removeAttribute("data-storefront-type");
    document.getElementById("active-storefront-styles")?.remove();
    [
      "--store-primary",
      "--store-primary-hover",
      "--store-primary-subtle",
      "--store-primary-soft",
      "--store-primary-glow",
      "--store-on-primary",
      "--store-paper",
      "--store-white",
      "--store-surface-subtle",
      "--store-ink",
      "--store-muted",
      "--store-line",
      "--store-media-bg",
      "--store-green",
      "--store-green-dark",
      "--store-trust-blue",
      "--store-trust-blue-dark",
      "--store-trust-blue-bg",
      "--store-trust-blue-line",
      "--store-clay",
    ].forEach((name) => document.documentElement.style.removeProperty(name));
    state.activeTenant = null;
    if (storeInfoBanner) storeInfoBanner.classList.add("hidden");
    document.getElementById("platform-hero")?.classList.remove("hidden");
    document.getElementById("storefront-view")?.classList.add("hidden");
    setHeaderLogo();
    document.getElementById("header-platform-logo")?.classList.remove("hidden");
    const headerStoreIdentity = document.getElementById("header-store-identity");
    const headerStoreName = document.getElementById("header-store-name");
    if (headerStoreName) headerStoreName.textContent = "";
    headerStoreIdentity?.classList.add("hidden");
    renderFooterBrand();
    // The platform admin is kept on its own private entry point.
    document.getElementById("store-admin-footer-btn")?.classList.add("hidden");
    await loadPlatformStores();
    renderIcons();
    return;
  }

  // Subdomain Storefront Mode (e.g. alicebabycare.store254.co.ke)
  document.documentElement.setAttribute("data-storefront", "true");
  document.getElementById("platform-hero")?.classList.add("hidden");
  // Platform onboarding controls do not belong in a merchant storefront.
  document.querySelector(".platform-nav-links")?.remove();
  document.getElementById("platform-mobile-menu")?.remove();
  if (state.initialSearchQuery) {
    const pcSearch = document.getElementById("search-input");
    const mobSearch = document.getElementById("mobile-search-input");
    if (pcSearch) pcSearch.value = state.initialSearchQuery;
    if (mobSearch) mobSearch.value = state.initialSearchQuery;
    if (typeof syncSearchClearButtons === "function") syncSearchClearButtons();
  }
  // Show Store Admin button on store subdomains, NEVER show Super Admin
  document.getElementById("store-admin-footer-btn")?.classList.remove("hidden");
  const [res] = await Promise.all([
    apiFetch("/api/store", { cache: "no-store" }),
    loadCategories(),
    loadItems(),
  ]);
  if (res.ok && res.data.success) {
    state.activeTenant = res.data.data;
    const tplMeta = window.Store254Templates?.resolveForTenant?.(state.activeTenant);
    const usesRentalsTemplate = Boolean(
      tplMeta?.id === "rentals" ||
      state.activeTenant?.businessType === "RENTALS" ||
      state.activeTenant?.settings?.templateId === "rentals"
    );
    const usesSpecializedTemplate = Boolean(
      usesRentalsTemplate ||
      tplMeta?.id === "real-estate" ||
      state.activeTenant?.businessType === "REAL_ESTATE" ||
      state.activeTenant?.settings?.templateId === "real-estate"
    );

    if (usesSpecializedTemplate) {
      document.documentElement.setAttribute("data-active-template", usesRentalsTemplate ? "rentals" : "real-estate");
      await mountRealEstateTemplateIfActive(state.activeTenant);
      document.getElementById("storefront-loading-screen")?.classList.add("hidden");
      document.documentElement.removeAttribute("data-storefront-pending");
    } else {
      document.documentElement.removeAttribute("data-active-template");
      await Promise.all([
        applyStorefrontSettings(state.activeTenant.settings),
        loadDynamicFilters(),
      ]);
      await loadCategories();
      renderStoreBanner();
      document.getElementById("storefront-loading-screen")?.classList.add("hidden");
      document.documentElement.removeAttribute("data-storefront-pending");
      document.getElementById("storefront-view")?.classList.remove("hidden");
      syncStorefrontStickyOffset();
    }
    updateWishlistButton();
    if (typeof hydrateStorefrontCustomerSession === "function") {
      await hydrateStorefrontCustomerSession();
    }
    if (!usesSpecializedTemplate && state.initialItemSlug && typeof viewItemDetails === "function") {
      const targetSlug = state.initialItemSlug;
      state.initialItemSlug = "";
      let matchedItem = (state.items || []).find((i) => i.slug === targetSlug);
      if (!matchedItem) {
        const singleRes = await apiFetch(`/api/items/${encodeURIComponent(targetSlug)}`);
        if (singleRes.ok && singleRes.data?.success && singleRes.data.data) {
          matchedItem = singleRes.data.data;
          state.items = [matchedItem, ...(state.items || [])];
        }
      }
      if (matchedItem) {
        await viewItemDetails(matchedItem.id, { updateHistory: false });
      }
    }
  } else {
    const reason = res.data?.error?.message;
    const isSuspended = res.data?.error?.code === "TENANT_SUSPENDED";
    // Keep tenant hosts in storefront mode even when the store is unavailable.
    // Falling back to the platform homepage makes a store URL appear to change
    // websites during refreshes or temporary API failures.
    state.activeTenant = null;
    document.documentElement.setAttribute("data-storefront", "true");
    document.getElementById("platform-hero")?.classList.add("hidden");
    document.getElementById("storefront-loading-screen")?.classList.add("hidden");
    document.documentElement.removeAttribute("data-storefront-pending");
    document.getElementById("storefront-view")?.classList.remove("hidden");
    document.getElementById("store-admin-footer-btn")?.classList.remove("hidden");
    if (isSuspended) {
      const suspendedDetails = res.data?.error?.details || {};
      const storeLabel = suspendedDetails.storeName || state.activeTenantSlug || "This store";
      const storeHost =
        suspendedDetails.customDomain ||
        (suspendedDetails.subdomain ? `${suspendedDetails.subdomain}.store254.co.ke` : "") ||
        (state.activeTenantSlug ? `${state.activeTenantSlug}.store254.co.ke` : window.location.host);

      document.documentElement.setAttribute("data-storefront-suspended", "true");
      document.title = `${storeLabel} — Temporarily Paused | Store254`;
      setHeaderLogo(DEFAULT_STORE_LOGO, `${storeLabel} (${storeHost})`);
      document.getElementById("store-admin-footer-btn")?.classList.add("hidden");
      document.getElementById("whatsapp-quick-contact")?.classList.add("hidden");
      const storefront = document.getElementById("storefront-view");
      if (storefront) {
        storefront.innerHTML = `
          <section class="storefront-maintenance" aria-labelledby="maintenance-title" role="status">
            <div class="storefront-maintenance-art" aria-hidden="true">
              <span class="maintenance-orbit maintenance-orbit-one"></span>
              <span class="maintenance-orbit maintenance-orbit-two"></span>
              <span class="maintenance-spark maintenance-spark-one">✦</span>
              <span class="maintenance-spark maintenance-spark-two">✦</span>
              <div class="maintenance-toolbox"><i data-lucide="pause-circle"></i></div>
            </div>
            <p class="storefront-maintenance-eyebrow">${escapeHtml(storeHost)} &bull; Storefront Paused</p>
            <h1 id="maintenance-title">${escapeHtml(storeLabel)} is temporarily paused</h1>
            <p class="storefront-maintenance-copy">Only this individual store (<strong>${escapeHtml(storeHost)}</strong>) is currently offline. The main Store254 platform and other Kenyan storefronts remain online.</p>
            <div class="storefront-maintenance-status"><span></span> Store paused &bull; Store254 is online</div>
            <div class="storefront-maintenance-actions">
              <button type="button" class="storefront-maintenance-retry" onclick="window.location.reload()"><i data-lucide="refresh-cw"></i> Check this store again</button>
              <a href="https://store254.co.ke/" class="storefront-maintenance-home">Browse Store254 Marketplace &rarr;</a>
            </div>
            <p class="storefront-maintenance-signoff">Store owner? <a href="/admin.html">Sign in to Store Admin</a> to manage billing &amp; reactivation.</p>
          </section>`;
      }
    } else {
      showToast(reason || `We couldn’t load the ${state.activeTenantSlug} storefront. Please try again shortly.`, "error");
    }
    const catalog = document.getElementById("items-grid");
    if (!isSuspended && catalog) {
      const targetHost = state.activeTenantSlug ? `${state.activeTenantSlug}.store254.co.ke` : window.location.host;
      catalog.innerHTML = `
        <div class="col-span-full rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <h2 class="text-lg font-bold text-slate-900">${escapeHtml(targetHost)} is temporarily unavailable</h2>
          <p class="mt-2 text-sm text-slate-500">Only this individual storefront could not be loaded right now. Store254 platform services remain online.</p>
          <div class="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button type="button" onclick="window.location.reload()" class="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Try again</button>
            <a href="https://store254.co.ke/" class="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 no-underline">Browse Store254 Marketplace</a>
          </div>
        </div>`;
    }
  }

  renderIcons();
}

function initializeShowcaseCarousel() {
  const carousel = document.querySelector(".showcase-carousel");
  if (!carousel) return;
  const slides = [...carousel.querySelectorAll("[data-showcase-slide]")];
  const dots = [...document.querySelectorAll("[data-showcase-dot]")];
  if (slides.length < 2 || dots.length !== slides.length) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let activeIndex = slides.findIndex((slide) => slide.classList.contains("is-active"));
  let timer;

  const showSlide = (index) => {
    activeIndex = (index + slides.length) % slides.length;
    slides.forEach((slide, slideIndex) => {
      const active = slideIndex === activeIndex;
      slide.dataset.stackPosition = String((slideIndex - activeIndex + slides.length) % slides.length);
      slide.classList.toggle("is-active", active);
      slide.setAttribute("aria-hidden", String(!active));
    });
    dots.forEach((dot, dotIndex) => dot.setAttribute("aria-current", String(dotIndex === activeIndex)));
    const ownerLabel = document.getElementById("featured-store-owner");
    if (ownerLabel) ownerLabel.textContent = slides[activeIndex].dataset.ownerName || "Store owner";
  };
  const stop = () => {
    window.clearInterval(timer);
    timer = undefined;
  };
  const start = () => {
    stop();
    if (reducedMotion.matches || document.hidden) return;
    timer = window.setInterval(() => showSlide(activeIndex + 1), 5200);
  };

  dots.forEach((dot, index) => dot.addEventListener("click", () => {
    showSlide(index);
    start();
  }));
  carousel.addEventListener("mouseenter", stop);
  carousel.addEventListener("mouseleave", start);
  carousel.addEventListener("focusin", stop);
  carousel.addEventListener("focusout", (event) => {
    if (!carousel.contains(event.relatedTarget)) start();
  });
  document.addEventListener("visibilitychange", start);
  reducedMotion.addEventListener?.("change", start);
  showSlide(Math.max(activeIndex, 0));
  start();
}

// Sync mobile search input with main search
function syncMobileSearch(val) {
  const pcInput = document.getElementById("search-input");
  if (pcInput) pcInput.value = val;
  if (typeof syncSearchClearButtons === "function") syncSearchClearButtons();
  debouncedLoadItems();
}

function toggleDesktopFilters(forceOpen) {
  if (typeof toggleDesktopFilterDrawer === "function") {
    toggleDesktopFilterDrawer(forceOpen);
  }
}

function syncStorefrontStickyOffset() {
  const header = document.querySelector(".site-header, #site-header");
  const height = header?.getBoundingClientRect().height || 72;
  document.documentElement.style.setProperty("--storefront-sticky-offset", `${Math.ceil(height)}px`);
}

function toggleMobileFilters(show) {
  const drawer = document.getElementById("mobile-filter-drawer");
  if (!drawer) return;
  if (show === undefined) {
    drawer.classList.toggle("hidden");
  } else if (show) {
    drawer.classList.remove("hidden");
    if (typeof renderDynamicFiltersUI === "function") renderDynamicFiltersUI();
    if (typeof renderCategoryNavigation === "function") renderCategoryNavigation();
    const desktopSort = document.getElementById("sort-selector");
    if (desktopSort && typeof syncSortControls === "function") {
      syncSortControls(desktopSort.value);
    }
    renderIcons(drawer);
  } else {
    drawer.classList.add("hidden");
  }
}

function syncMobilePrice(val) {
  const numeric = Number(val) || 0;
  const maxBound = Number(state.priceRange?.max) || 200000;
  state.selectedPriceRange.max = numeric;
  state.priceFilterActive = numeric < maxBound;
  const maxEl = document.getElementById("price-filter-max");
  const label = document.getElementById("mobile-price-val");
  const pcMaxLabel = document.getElementById("price-label-max");
  if (maxEl) maxEl.value = String(numeric);
  if (label) {
    label.textContent = state.priceFilterActive
      ? `Up to KES ${numeric.toLocaleString()}`
      : `KES ${numeric.toLocaleString()}`;
  }
  if (pcMaxLabel) pcMaxLabel.textContent = `KES ${numeric.toLocaleString()}`;
  if (typeof renderPricePresets === "function") renderPricePresets();
  loadItems();
}

function syncMobileSort(val) {
  if (typeof syncSortControls === "function") {
    syncSortControls(val);
  } else {
    const desktopSort = document.getElementById("sort-selector");
    if (desktopSort) desktopSort.value = val;
  }
  loadItems();
}

window.addEventListener("resize", syncStorefrontStickyOffset, { passive: true });
