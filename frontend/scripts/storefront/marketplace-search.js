// Store254 International Ripple Marketplace Search (Homepage)
(() => {
  const BUYER_LOC_KEY = "store254_buyer_location_v1";
  let buyerCountyList = [];
  let selectedBuyerLocation = null; // { countyId, countyName, locationId, locationName, constituencyName, lat?, lng? }
  let activeCountyFilter = null;
  let searchAbortCtrl = null;
  let suggestTimer = null;
  let townSearchTimer = null;
  let expandFullSearch = false;
  let activeItemType = "";
  let inStockOnly = false;
  let currentSort = "smart";
  let globalBrowse = true;
  let activeCategory = "";
  let globalCategories = [];
  let suggestionVersion = 0;
  let lastQuery = "";
  const catalogPageSize = 24;
  let shownCount = catalogPageSize;
  let mixedResults = [];
  let comparisonCache = { until: 0, dataset: null };
  let comparisonRequest = null;

  function syncMarketplaceScope() {
    document.getElementById("marketplace-global-scope")?.setAttribute("aria-pressed", String(globalBrowse || !selectedBuyerLocation));
    document.getElementById("marketplace-nearby-scope")?.setAttribute("aria-pressed", String(!globalBrowse && Boolean(selectedBuyerLocation)));
    const label = document.getElementById("marketplace-nearby-label");
    if (label) label.textContent = selectedBuyerLocation?.locationName || "Near me";
  }

  function categoryMatches(row, category) {
    if (!category) return true;
    if (category.id === "services") return row.itemType === "SERVICE";
    const text = " " + [row.title, row.categoryName].join(" ").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ";
    return category.terms.some((term) => text.includes(" " + term + " "));
  }

  function makeCategoryButton(entry, child = false) {
    const button = document.createElement("button");
    button.type = "button"; button.className = child ? "marketplace-subcategory-card" : "marketplace-category-card";
    button.dataset.marketplaceCategory = entry.id;
    const icon = document.createElement("i"); icon.dataset.lucide = entry.icon;
    const label = document.createElement("span"); label.textContent = entry.label;
    button.append(icon, label);
    button.setAttribute("aria-pressed", String(entry.id === activeCategory));
    button.addEventListener("click", () => window.setMarketplaceCategory(entry.id));
    return button;
  }

  function renderCategorySelection() {
    const selected = globalCategories.find(entry => entry.id === activeCategory);
    const parentId = selected?.parent || selected?.id || "";
    const parent = globalCategories.find(entry => entry.id === parentId);
    document.getElementById("marketplace-category-grid")?.querySelectorAll("button").forEach(btn => {
      btn.setAttribute("aria-pressed", String(btn.dataset.marketplaceCategory === parentId));
    });
    const panel = document.getElementById("marketplace-subcategory-panel");
    const childrenHost = document.getElementById("marketplace-subcategory-grid");
    if (!panel || !childrenHost) return;
    const children = globalCategories.filter(entry => entry.parent && entry.parent === parentId);
    panel.hidden = children.length === 0;
    childrenHost.replaceChildren();
    if (!children.length || !parent) return;
    document.getElementById("marketplace-subcategory-title").textContent = parent.label;
    childrenHost.append(makeCategoryButton({id: parent.id, label:"All " + parent.label.toLowerCase(), icon:"layout-grid"},true));
    for (const entry of children) childrenHost.append(makeCategoryButton(entry,true));
    if (typeof renderIcons === "function") renderIcons();
  }

  async function loadGlobalCategories() {
    const host = document.getElementById("marketplace-category-grid");
    if (!host) return;
    try {
      const response = await fetch("/scripts/storefront/marketplace-categories.json?v=20261223-category-levels");
      if (!response.ok) throw Error("Categories unavailable");
      const entries = await response.json();
      globalCategories = Array.isArray(entries) ? entries : [];
      for (const entry of [{id:"", label:"All listings", icon:"layout-grid"}, ...globalCategories.filter(entry => !entry.parent)]) {
        host.append(makeCategoryButton(entry));
      }
      renderCategorySelection();
      if (typeof renderIcons === "function") renderIcons();
    } catch { host.textContent = "Categories are temporarily unavailable. You can still search above."; }
  }

  window.setMarketplaceGlobalScope = function () {
    globalBrowse = true; expandFullSearch = false; syncMarketplaceScope();
    window.runMarketplaceProductSearch();
  };
  window.chooseMarketplaceNearbyScope = function () {
    if (typeof window.openBuyerWelcomeModal === "function") window.openBuyerWelcomeModal(2);
  };
  window.setMarketplaceCategory = function (categoryId) {
    activeCategory = globalCategories.some((entry) => entry.id === categoryId) ? categoryId : "";
    renderCategorySelection();
    activeItemType = ""; inStockOnly = false; globalBrowse = true; expandFullSearch = false;
    document.querySelectorAll("[data-marketplace-type-btn]").forEach((btn) => btn.classList.toggle("is-active", btn.dataset.marketplaceTypeBtn === ""));
    const stock = document.getElementById("marketplace-instock-toggle");
    stock?.classList.remove("is-active"); stock?.setAttribute("aria-pressed", "false");
    syncMarketplaceScope(); return window.runMarketplaceProductSearch("");
  };

  async function readComparisons() {
    if (comparisonCache.dataset && Date.now() < comparisonCache.until) return comparisonCache.dataset;
    if (!comparisonRequest) {
      comparisonRequest = (async () => {
        try {
          const res = await apiFetch("/api/platform/comparisons");
          if (!res.ok || !res.data?.success || !Array.isArray(res.data.data)) return { data: [], categories: [] };
          const dataset = { data: res.data.data, categories: Array.isArray(res.data.categories) ? res.data.categories : [] };
          comparisonCache = { until: Date.now() + 60_000, dataset };
          return dataset;
        } catch { return { data: [], categories: [] }; }
      })().finally(() => { comparisonRequest = null; });
    }
    return comparisonRequest;
  }

  function comparisonRows(dataset, query, buyer, category) {
    const normalize = (text) => String(text || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const words = (normalize(query).match(/[a-z0-9]+/g) || []).map((word) => ({tvs:"tv",televisions:"television"}[word] || word));
    const catNames = new Map(dataset.categories.map((category) => [category.id, category.name]));
    return dataset.data.flatMap((product) => {
      if (product.status !== "PUBLISHED" || !/^[a-z0-9-]+$/i.test(String(product.slug || ""))) return [];
      const sourceOffers = Array.isArray(product.offers) ? product.offers : [];
      const eligible = sourceOffers.filter((offer) => {
        if (!Number.isFinite(Number(offer.price)) || Number(offer.price) <= 0) return false;
        if (offer.coverage !== "LOCAL") return true;
        if (!buyer) return true;
        if (!buyer.countyId || buyer.countyId !== offer.countyId) return false;
        if (offer.locationId && buyer.locationId) return offer.locationId === buyer.locationId;
        if (!offer.locationId && offer.locationName && buyer.locationName)
          return normalize(offer.locationName) === normalize(buyer.locationName);
        return true;
      }).sort((a,b) => Number(a.price) - Number(b.price));
      const best = eligible[0];
      if (!best) return [];
      const categoryName = catNames.get(product.categoryId) || "Product";
      if (!categoryMatches({title:product.title,categoryName,itemType:"PHYSICAL"}, category)) return [];
      const target = normalize([product.title, product.description, product.slug, product.attributes, categoryName,
        ...eligible.map((offer) => offer.sellerName)].join(" "));
      const compactTitle = normalize(product.title).replace(/[^a-z0-9]+/g, "");
      if (!words.every((word) => target.includes(word) || (word === "television" && /\btvs?\b/.test(target)) || (word === "tv" && /\btelevisions?\b/.test(target)) || (word.length > 2 && compactTitle.includes(word)))) return [];
      let images = [];
      try {
        const raw = typeof product.imageUrls === "string" ? JSON.parse(product.imageUrls) : product.imageUrls;
        if (Array.isArray(raw)) images = raw;
      } catch {}
      const rawImage = images[0] || product.imageUrl;
      let imageUrl = "";
      if (rawImage) {
        try {
          const parsed = new URL(rawImage, location.origin);
          if (["http:", "https:"].includes(parsed.protocol)) imageUrl = parsed.href;
        } catch {}
      }
      const age = Date.now() - Date.parse(String(best.originalPriceCheckedOn || "") + "T00:00:00Z");
      const original = Number(best.originalPrice);
      const validSale = best.productUrl && Number.isSafeInteger(original) && original > Number(best.price)
        && age >= 0 && age < 7 * 24 * 60 * 60 * 1000;
      return [{ id: product.id, kind: "COMPARISON", title: product.title, itemType: "PHYSICAL", currency: "KES",
        images: imageUrl ? [imageUrl] : [], categoryName, basePrice: Number(best.price), compareAtPrice: validSale ? original : null,
        comparisonHref: "/compare/" + encodeURIComponent(product.slug), sellerCount: new Set(eligible.map((offer) => normalize(offer.sellerName))).size }];
    });
  }

  function mixMarketplaceRows(items, comparisons, sort) {
    if (sort === "price_asc" || sort === "price_desc") {
      return [...items, ...comparisons].sort((a,b) => {
        const x = Number(a.startingPrice ?? a.basePrice), y = Number(b.startingPrice ?? b.basePrice);
        if (!Number.isFinite(x) || x <= 0) return !Number.isFinite(y) || y <= 0 ? 0 : 1;
        if (!Number.isFinite(y) || y <= 0) return -1;
        return sort === "price_asc" ? x-y : y-x;
      });
    }
    const merged = [];
    let comp = 0;
    items.forEach((item, index) => {
      merged.push(item);
      if (index % 3 === 2 && comp < comparisons.length) merged.push(comparisons[comp++]);
    });
    return [...merged, ...comparisons.slice(comp)];
  }


  function loadSavedBuyerLocation() {
    try {
      const raw = localStorage.getItem(BUYER_LOC_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && (parsed.locationId || parsed.countyId || (typeof parsed.lat === "number" && typeof parsed.lng === "number"))
        ? parsed
        : null;
    } catch {
      return null;
    }
  }

  function saveBuyerLocation(loc) {
    selectedBuyerLocation = loc;
    globalBrowse = !loc;
    try {
      if (loc) localStorage.setItem(BUYER_LOC_KEY, JSON.stringify(loc));
      else localStorage.removeItem(BUYER_LOC_KEY);
    } catch {}
    syncLocationPillUI();
    syncMarketplaceScope();
    window.dispatchEvent(new CustomEvent("store254:buyer-location-changed", { detail: loc }));
  }

  window.getStore254BuyerLocation = function getStore254BuyerLocation() {
    return selectedBuyerLocation;
  };

  function syncLocationPillUI() {
    const labelEl = document.getElementById("marketplace-location-pill-label");
    const clearBtn = document.getElementById("marketplace-location-clear");
    if (labelEl) {
      if (!selectedBuyerLocation) {
        labelEl.textContent = "All Kenya (Set your town)";
        if (clearBtn) clearBtn.classList.add("hidden");
      } else {
        if (selectedBuyerLocation.locationName) {
          const parts = [selectedBuyerLocation.locationName, selectedBuyerLocation.countyName].filter(Boolean);
          labelEl.textContent = `Near: ${parts.join(", ")}`;
        } else if (typeof selectedBuyerLocation.lat === "number") {
          labelEl.textContent = "Near: My GPS Location";
        }
        if (clearBtn) clearBtn.classList.remove("hidden");
      }
    }
    if (typeof window.syncMarketplaceHeaderState === "function") {
      window.syncMarketplaceHeaderState();
    }
    if (typeof window.filterPlatformStores === "function") {
      window.filterPlatformStores();
    }
  }

  function formatItemDirectUrl(storeSubdomain, itemSlug) {
    const base = typeof getStoreUrl === "function" ? getStoreUrl(storeSubdomain) : `/?store=${encodeURIComponent(storeSubdomain)}`;
    if (base.includes("?store=")) {
      return base;
    }
    const cleanBase = base.endsWith("/") ? base.slice(0, -1) : base;
    return `${cleanBase}/item/${encodeURIComponent(itemSlug)}`;
  }

  function formatKesPrice(amount, currency = "KES") {
    const num = Number(amount || 0);
    return `${escapeHtml(currency)} ${num.toLocaleString("en-KE")}`;
  }

  async function ensureBuyerCountiesLoaded() {
    if (buyerCountyList.length > 0) return buyerCountyList;
    if (Array.isArray(window.__store254CountiesCache) && window.__store254CountiesCache.length > 0) {
      buyerCountyList = window.__store254CountiesCache;
      return buyerCountyList;
    }
    let res = await apiFetch("/api/platform/locations/counties");
    if (!res.ok || !Array.isArray(res.data?.counties)) {
      res = await apiFetch("/api/platform/locations/counties");
    }
    if (res.ok && Array.isArray(res.data?.counties) && res.data.counties.length > 0) {
      buyerCountyList = res.data.counties;
      window.__store254CountiesCache = buyerCountyList;
    }
    return buyerCountyList;
  }

  window.retryLoadMarketplaceCounties = async function retryLoadMarketplaceCounties() {
    await ensureBuyerCountiesLoaded();
    renderBuyerCountyChips(document.getElementById("marketplace-county-filter")?.value || "");
  };

  window.toggleMarketplaceLocationPanel = async function toggleMarketplaceLocationPanel(force) {
    const panel = document.getElementById("marketplace-location-panel");
    if (!panel) return;
    const open = typeof force === "boolean" ? force : panel.classList.contains("hidden");
    panel.classList.toggle("hidden", !open);
    if (open) {
      window.backToMarketplaceCountyStep();
      await ensureBuyerCountiesLoaded();
      renderBuyerCountyChips(document.getElementById("marketplace-county-filter")?.value || "");
      document.getElementById("marketplace-county-filter")?.focus();
    }
  };

  window.backToMarketplaceCountyStep = function backToMarketplaceCountyStep() {
    const countyStep = document.getElementById("marketplace-county-step");
    const townWrap = document.getElementById("marketplace-town-search-wrap");
    const countyInput = document.getElementById("marketplace-county-filter");
    if (townWrap) townWrap.classList.add("hidden");
    if (countyStep) countyStep.classList.remove("hidden");
    if (countyInput) {
      countyInput.value = "";
      if (buyerCountyList.length > 0) {
        renderBuyerCountyChips("");
      }
      countyInput.focus();
    }
  };

  function renderBuyerCountyChips(filterText) {
    const listEl = document.getElementById("marketplace-county-list");
    if (!listEl) return;
    if (buyerCountyList.length === 0) {
      listEl.innerHTML = `<button type="button" data-mp-action="retry-counties" class="text-xs font-semibold text-emerald-700 underline px-2 py-1">Could not load counties — tap to retry</button>`;
      return;
    }
    const norm = (s) => String(s || "").toLowerCase().replace(/['’-]/g, "").trim();
    const q = norm(filterText);
    const matches = q
      ? buyerCountyList.filter((c) => norm(c.name).includes(q) || c.name.toLowerCase().includes(String(filterText || "").trim().toLowerCase()))
      : buyerCountyList.slice(0, 12);

    if (matches.length === 0) {
      listEl.innerHTML = `<span class="text-xs text-slate-500 px-2 py-1">No matching county</span>`;
      return;
    }

    listEl.innerHTML = matches
      .map((c) => {
        const isSel = activeCountyFilter?.id === c.id;
        return `<button type="button" data-mp-action="select-county" data-county-id="${escapeHtml(c.id)}" class="marketplace-county-pill ${isSel ? "is-selected" : ""}">${escapeHtml(c.name)}</button>`;
      })
      .join("");
  }

  window.onMarketplaceCountyInput = async function onMarketplaceCountyInput(val) {
    if (buyerCountyList.length === 0) {
      await ensureBuyerCountiesLoaded();
    }
    renderBuyerCountyChips(val);
  };

  window.selectMarketplaceCounty = function selectMarketplaceCounty(countyId) {
    activeCountyFilter = buyerCountyList.find((c) => c.id === countyId) || null;
    const countyStep = document.getElementById("marketplace-county-step");
    const townWrap = document.getElementById("marketplace-town-search-wrap");
    const townHint = document.getElementById("marketplace-town-county-label");
    if (countyStep) countyStep.classList.add("hidden");
    if (townWrap) townWrap.classList.remove("hidden");
    if (townHint && activeCountyFilter) {
      townHint.textContent = activeCountyFilter.name;
    }
    const townInput = document.getElementById("marketplace-town-search");
    if (townInput) {
      townInput.value = "";
      townInput.focus();
      onMarketplaceTownInput("");
    }
  };

  window.onMarketplaceTownInput = function onMarketplaceTownInput(val) {
    clearTimeout(townSearchTimer);
    townSearchTimer = setTimeout(async () => {
      const resultsEl = document.getElementById("marketplace-town-results");
      if (!resultsEl || !activeCountyFilter) return;
      const q = String(val || "").trim();
      const url = `/api/platform/locations/towns?countyId=${encodeURIComponent(activeCountyFilter.id)}&q=${encodeURIComponent(q)}&limit=10`;
      const res = await apiFetch(url);
      const locs = res.ok && Array.isArray(res.data?.locations) ? res.data.locations : [];
      if (locs.length === 0) {
        resultsEl.innerHTML = `<div class="p-2.5 text-xs text-slate-500">No matching centres in ${escapeHtml(activeCountyFilter.name)}.</div>`;
        return;
      }
      resultsEl.innerHTML = locs
        .map((loc) => {
          const payload = {
            id: loc.id || loc.locationId || "",
            locationId: loc.locationId || loc.id || "",
            name: loc.name || loc.locationName || "",
            locationName: loc.locationName || loc.name || "",
            countyId: loc.countyId || activeCountyFilter?.id || "",
            countyName: loc.countyName || activeCountyFilter?.name || "",
            constituencyName: loc.constituencyName || "",
          };
          return `
          <button type="button" data-mp-action="select-buyer-location" data-loc="${escapeHtml(JSON.stringify(payload))}" class="w-full text-left px-3 py-2 hover:bg-emerald-50 flex items-center justify-between gap-2 border-b border-slate-100 last:border-0 text-xs">
            <div>
              <strong class="text-slate-800 block">${escapeHtml(loc.name)}</strong>
              <span class="text-[11px] text-emerald-700">${escapeHtml(loc.constituencyName || "")} · ${escapeHtml(loc.countyName || activeCountyFilter.name)}</span>
            </div>
            <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">${escapeHtml(loc.kind === "TOWN" ? "Town" : loc.kind === "ESTATE" ? "Estate" : "Centre")}</span>
          </button>`;
        })
        .join("");
    }, 160);
  };

  window.selectMarketplaceBuyerLocation = function selectMarketplaceBuyerLocation(loc) {
    if (!loc || (!loc.id && !loc.locationId && !loc.countyId)) return;
    globalBrowse = false;
    saveBuyerLocation({
      locationId: loc.locationId || loc.id || null,
      locationName: loc.locationName || loc.name || "",
      countyId: loc.countyId || "",
      countyName: loc.countyName || activeCountyFilter?.name || "",
      constituencyName: loc.constituencyName || "",
    });
    window.toggleMarketplaceLocationPanel(false);
    expandFullSearch = false;
    window.runMarketplaceProductSearch();
  };

  window.clearMarketplaceBuyerLocation = function clearMarketplaceBuyerLocation() {
    globalBrowse = true;
    saveBuyerLocation(null);
    expandFullSearch = false;
    window.runMarketplaceProductSearch();
  };

  async function resolveAndSaveNearestCoords(lat, lng, fallbackSource) {
    const query =
      Number.isFinite(lat) && Number.isFinite(lng)
        ? `?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
        : "";
    try {
      const res = await apiFetch(`/api/platform/locations/nearest${query}`);
      const loc = res?.data?.location;
      if (res.ok && loc && loc.id) {
        const saved = {
          locationId: loc.id,
          locationName: loc.name,
          countyId: loc.countyId,
          countyName: loc.countyName || "",
          constituencyName: loc.constituencyName || "",
          lat: Number.isFinite(lat) ? lat : loc.latitude,
          lng: Number.isFinite(lng) ? lng : loc.longitude,
        };
        saveBuyerLocation(saved);
        window.toggleMarketplaceLocationPanel(false);
        expandFullSearch = false;
        window.runMarketplaceProductSearch();
        return { ok: true, source: res.data.source || fallbackSource, location: saved };
      }
    } catch {}

    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const approx = {
        lat,
        lng,
        locationName: "My GPS Area",
        countyName: "",
      };
      saveBuyerLocation(approx);
      window.toggleMarketplaceLocationPanel(false);
      expandFullSearch = false;
      window.runMarketplaceProductSearch();
      return { ok: true, source: "gps", location: approx };
    }
    return { ok: false };
  }

  window.useBrowserGpsLocation = async function useBrowserGpsLocation(onResult) {
    const labelEl = document.getElementById("marketplace-location-pill-label");
    if (labelEl) labelEl.textContent = "Detecting location...";

    let settled = false;
    let guardTimer = null;
    const emitResult = (payload) => {
      if (settled) return;
      settled = true;
      if (guardTimer) clearTimeout(guardTimer);
      if (!payload?.ok) {
        syncLocationPillUI();
      }
      if (typeof onResult === "function") onResult(payload);
    };

    const finishWithFallback = async (reasonMsg) => {
      try {
        const netRes = await resolveAndSaveNearestCoords(NaN, NaN, "network");
        if (netRes.ok) {
          emitResult(netRes);
          return;
        }
      } catch {}
      syncLocationPillUI();
      if (typeof showToast === "function") showToast(reasonMsg, true);
      emitResult({ ok: false, message: reasonMsg });
    };

    try {
      if (!navigator.geolocation) {
        await finishWithFallback("Browser location is unavailable. Please select your County below.");
        return;
      }

      guardTimer = setTimeout(() => {
        finishWithFallback("Location detection timed out. Please select your County below.");
      }, 4500);

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          if (settled) return;
          clearTimeout(guardTimer);
          const lat = Number(pos.coords.latitude.toFixed(5));
          const lng = Number(pos.coords.longitude.toFixed(5));
          const resolved = await resolveAndSaveNearestCoords(lat, lng, "gps");
          emitResult(resolved?.ok ? resolved : { ok: false, message: "Could not match GPS coordinates. Please select your County below." });
        },
        async (err) => {
          if (settled) return;
          clearTimeout(guardTimer);
          const msg =
            err && err.code === 1
              ? "Location permission was denied. Please select your County below."
              : "Could not detect precise GPS signal. Please select your County below.";
          await finishWithFallback(msg);
        },
        { enableHighAccuracy: false, timeout: 4000, maximumAge: 180000 }
      );
    } catch {
      await finishWithFallback("Could not detect location automatically. Please select your County below.");
    }
  };

  window.onMarketplaceQueryInput = function onMarketplaceQueryInput(val) {
    const clearSearchBtn = document.getElementById("marketplace-query-clear");
    if (clearSearchBtn) clearSearchBtn.classList.toggle("hidden", !val || !val.trim());

    clearTimeout(suggestTimer);
    const requestVersion = ++suggestionVersion;
    const sugBox = document.getElementById("marketplace-suggest-dropdown");
    const q = String(val || "").trim();
    if (q.length < 2) {
      if (sugBox) {
        sugBox.classList.add("hidden");
        sugBox.innerHTML = "";
      }
      return;
    }

    suggestTimer = setTimeout(async () => {
      const res = await apiFetch(`/api/platform/search/suggest?q=${encodeURIComponent(q)}&limit=6`);
      if (!sugBox || requestVersion !== suggestionVersion) return;
      const suggestions = res.ok && Array.isArray(res.data?.suggestions) ? res.data.suggestions : [];
      const stores = res.ok && Array.isArray(res.data?.stores) ? res.data.stores : [];
      if (suggestions.length === 0 && stores.length === 0) {
        sugBox.classList.add("hidden");
        return;
      }

      const itemBtns = suggestions
        .map(
          (term) => `
          <button type="button" data-mp-action="pick-suggestion" data-term="${escapeHtml(term)}" class="w-full text-left px-3.5 py-2 hover:bg-emerald-50 flex items-center gap-2 text-xs text-slate-700 border-b border-slate-100">
            <i data-lucide="search" class="w-3.5 h-3.5 text-emerald-600 shrink-0"></i>
            <span class="truncate font-semibold">${escapeHtml(term)}</span>
          </button>`
        )
        .join("");

      const storeBtns = stores
        .map(
          (st) => `
          <a href="${escapeHtml(getStoreUrl(st.subdomain))}" class="w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs text-slate-700 border-b border-slate-100 last:border-0 no-underline">
            <span class="flex items-center gap-2 truncate"><i data-lucide="store" class="w-3.5 h-3.5 text-slate-500 shrink-0"></i><strong class="truncate">${escapeHtml(st.name)}</strong></span>
            <span class="text-[10px] text-emerald-700 shrink-0">${escapeHtml(st.locationLabel || `${st.subdomain}.store254.co.ke`)}</span>
          </a>`
        )
        .join("");

      sugBox.innerHTML = itemBtns + storeBtns;
      sugBox.classList.remove("hidden");
      if (typeof renderIcons === "function") renderIcons();
    }, 180);
  };

  window.pickMarketplaceSuggestion = function pickMarketplaceSuggestion(term) {
    const input = document.getElementById("marketplace-product-query");
    if (input) input.value = term;
    const sugBox = document.getElementById("marketplace-suggest-dropdown");
    if (sugBox) sugBox.classList.add("hidden");
    expandFullSearch = false;
    window.runMarketplaceProductSearch(undefined, { userInitiated: true });
  };

  window.clearMarketplaceQuery = function clearMarketplaceQuery() {
    const input = document.getElementById("marketplace-product-query");
    if (input) input.value = "";
    const clearSearchBtn = document.getElementById("marketplace-query-clear");
    if (clearSearchBtn) clearSearchBtn.classList.add("hidden");
    window.runMarketplaceProductSearch();
  };

  window.setMarketplaceTypeFilter = function setMarketplaceTypeFilter(type) {
    activeItemType = type || "";
    document.querySelectorAll("[data-marketplace-type-btn]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-marketplace-type-btn") === activeItemType);
    });
    window.runMarketplaceProductSearch();
  };

  window.toggleMarketplaceInStock = function toggleMarketplaceInStock() {
    inStockOnly = !inStockOnly;
    const btn = document.getElementById("marketplace-instock-toggle");
    if (btn) {
      btn.classList.toggle("is-active", inStockOnly);
      btn.setAttribute("aria-pressed", String(inStockOnly));
    }
    window.runMarketplaceProductSearch();
  };

  window.onMarketplaceSortChange = function onMarketplaceSortChange(val) {
    currentSort = val || "smart";
    window.runMarketplaceProductSearch();
  };

  function renderOnboardingEmptyProductsState(query, buyerLoc) {
    const locName = buyerLoc?.locationName
      ? [buyerLoc.locationName, buyerLoc.countyName].filter(Boolean).join(", ")
      : "";
    const heading = query
      ? `"${escapeHtml(query)}" not found`
      : "Product not found";
    const where = locName ? ` in ${escapeHtml(locName)}` : "";

    return `
      <div class="col-span-full marketplace-onboarding-empty-card flex flex-col items-center text-center bg-white rounded-2xl border border-slate-200 px-5 py-6 shadow-sm">
        <span class="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 mb-2.5" aria-hidden="true">
          <i data-lucide="package-search" class="w-5 h-5"></i>
        </span>
        <h3 class="onboarding-empty-title m-0 text-slate-900 font-extrabold text-sm sm:text-base">${heading}</h3>
        <p class="onboarding-empty-copy max-w-md mt-1 mb-0 text-slate-600 text-xs sm:text-sm leading-relaxed">
          We are working to add more products and stores${where}. Please check back soon.
        </p>
        <div class="onboarding-empty-actions flex flex-wrap items-center justify-center gap-2 mt-3.5">
          ${
            query
              ? `<button type="button" data-mp-action="clear-query" class="onboarding-empty-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-white border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition-colors">
                  <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                  <span>Clear search</span>
                </button>`
              : ""
          }
          <button type="button" data-mp-action="open-onboard" class="onboarding-empty-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold cursor-pointer transition-colors">
            <i data-lucide="plus-circle" class="w-3.5 h-3.5"></i>
            <span>Add a store</span>
          </button>
        </div>
      </div>`;
  }

  window.expandMarketplaceSearchNationwide = function expandMarketplaceSearchNationwide() {
    expandFullSearch = true;
    window.runMarketplaceProductSearch();
  };

  function renderMixedMarketplaceGrid() {
    const gridEl = document.getElementById("marketplace-search-results");
    if (!gridEl) return;
      gridEl.innerHTML = mixedResults.slice(0, shownCount)
        .map((item) => {
          const comparison = item.kind === "COMPARISON";
          const store = item.store || {};
          const isService = item.itemType === "SERVICE";
          const artwork = typeof window !== "undefined" && window.Store254ItemArtwork
            ? window.Store254ItemArtwork
            : null;
          const artCtx = {
            categoryName: item.categoryName,
            businessType: item.store?.businessType,
            storeName: item.store?.name,
          };
          const hasPhoto = Array.isArray(item.images) && Boolean(item.images[0]);
          const fallbackDataUri = artwork ? artwork.buildDataUri(item, artCtx) : "/assets/store254Icon.webp";
          const fallbackStageHtml = artwork ? artwork.renderStageHtml(item, artCtx) : "";
          const imgUrl = hasPhoto ? item.images[0] : fallbackDataUri;
          const hasDisc = item.compareAtPrice && item.compareAtPrice > item.basePrice;
          const locBadge = store.locationLabel ? escapeHtml(store.locationLabel) : "";
          const quickCartPayload = escapeHtml(
            JSON.stringify({
              itemId: item.id,
              storeId: store.id,
              storeName: store.name,
              storeSubdomain: store.subdomain,
              storeLocationLabel: store.locationLabel || "",
              title: item.title,
              unitPrice: item.startingPrice ?? item.basePrice,
              currency: item.currency || "KES",
              image: imgUrl,
              quantity: 1,
              itemType: item.itemType,
            })
          );
          const mediaHtml = hasPhoto
            ? `<img src="${escapeHtml(item.images[0])}" alt="${escapeHtml(item.title)}" loading="lazy" data-mp-broken-artwork="1" />
               <div class="item-artwork-onerror hidden w-full h-full">${fallbackStageHtml}</div>`
            : fallbackStageHtml || `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(item.title)}" loading="lazy" />`;
          const availabilityLabel = comparison ? "Compare prices" : isService
            ? (item.inStock ? "Bookable" : "Paused")
            : (item.inStock ? "Available" : "Out of stock");
          const availabilityClass = comparison ? "text-emerald-700" : isService
            ? (item.inStock ? "text-indigo-700" : "text-amber-700")
            : (item.inStock ? "text-emerald-700" : "text-amber-700");
          const actionLabel = isService ? "Book" : "+ Cart";
          return `
            <article class="marketplace-product-card" ${comparison ? 'data-marketplace-comparison="true"' : `role="button" tabindex="0" data-mp-quick-view="${escapeHtml(item.id)}"`}>
              <div class="marketplace-product-media">
                ${mediaHtml}
                ${locBadge ? `<span class="marketplace-ring-badge ring-local">${locBadge}</span>` : ""}
              </div>
              <div class="marketplace-product-body">
                <span class="marketplace-product-cat">${escapeHtml(item.categoryName || (isService ? "Service" : item.itemType))}</span>
                <h3 class="marketplace-product-title">${comparison ? `<a href="${escapeHtml(item.comparisonHref)}">${escapeHtml(item.title)}</a>` : escapeHtml(item.title)}</h3>
                <div class="marketplace-product-price-row">
                  <strong>${comparison && item.sellerCount > 1 ? '<span class="marketplace-price-prefix">From</span>' : ""}${formatKesPrice(item.startingPrice ?? item.basePrice, item.currency)}</strong>
                  ${hasDisc ? `<del>${formatKesPrice(item.compareAtPrice, item.currency)}</del>` : ""}
                </div>
                <div class="marketplace-product-store-row">
                  <span class="truncate">${comparison ? `${item.sellerCount} listed seller${item.sellerCount === 1 ? "" : "s"}` : escapeHtml(store.name)}</span>
                  <span class="shrink-0 font-semibold ${availabilityClass}">${availabilityLabel}</span>
                </div>
                <div class="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span class="text-[11px] font-bold text-slate-500">${comparison ? "Seller listings" : "Quick View"}</span>
                  ${
                    comparison ? `<a href="${escapeHtml(item.comparisonHref)}" class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-700 text-emerald-800 border-emerald-200 hover:text-white text-[11px] font-extrabold border transition-colors">Compare</a>`
                    : item.inStock
                      ? `<button type="button" data-mp-action="quick-add" data-item="${quickCartPayload}" class="px-2.5 py-1 rounded-lg ${isService ? "bg-indigo-50 hover:bg-indigo-700 text-indigo-800 border-indigo-200" : "bg-emerald-50 hover:bg-emerald-700 text-emerald-800 border-emerald-200"} hover:text-white text-[11px] font-extrabold border transition-colors">${actionLabel}</button>`
                      : ""
                  }
                </div>
              </div>
            </article>`;
        })
        .join("");

    document.getElementById("marketplace-show-more-btn")?.classList.toggle("hidden", shownCount >= mixedResults.length);
    if (typeof renderIcons === "function") renderIcons();
  }

  window.runMarketplaceProductSearch = async function runMarketplaceProductSearch(overrideQuery, opts = {}) {
    const input = document.getElementById("marketplace-product-query");
    if (typeof overrideQuery === "string" && input) {
      input.value = overrideQuery;
      const clearSearchBtn = document.getElementById("marketplace-query-clear");
      if (clearSearchBtn) clearSearchBtn.classList.toggle("hidden", !overrideQuery.trim());
    }
    const q = (input?.value || "").trim();
    lastQuery = q;
    clearTimeout(suggestTimer);
    suggestionVersion++;
    if (opts?.userInitiated) expandFullSearch = false;

    const sugBox = document.getElementById("marketplace-suggest-dropdown");
    if (sugBox) sugBox.classList.add("hidden");

    const buyer = globalBrowse ? null : selectedBuyerLocation;
    const category = globalCategories.find((entry) => entry.id === activeCategory);

    const resultsWrap = document.getElementById("marketplace-search-results-wrap");
    const gridEl = document.getElementById("marketplace-search-results");
    const statusEl = document.getElementById("marketplace-ripple-headline");
    const trailEl = document.getElementById("marketplace-ripple-trail");
    if (!gridEl || !resultsWrap) return;

    resultsWrap.classList.remove("hidden");
    if (statusEl) statusEl.textContent = "Searching listings…";
    document.getElementById("marketplace-show-more-btn")?.classList.add("hidden");
    gridEl.innerHTML = Array.from({ length: 4 }, () => `
      <div class="marketplace-result-skeleton animate-pulse">
        <div class="h-36 bg-slate-200 rounded-xl mb-3"></div>
        <div class="h-3 bg-slate-200 rounded w-1/2 mb-2"></div>
        <div class="h-4 bg-slate-200 rounded w-4/5 mb-2"></div>
        <div class="h-4 bg-slate-200 rounded w-1/3"></div>
      </div>`).join("");

    if (searchAbortCtrl) searchAbortCtrl.abort();
    searchAbortCtrl = new AbortController();
    const signal = searchAbortCtrl.signal;
    const allowComparisons = category?.id !== "services" && !inStockOnly && (!activeItemType || activeItemType === "PHYSICAL");

    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (category) params.set("category", category.id);
    if (buyer?.locationId) params.set("locationId", buyer.locationId);
    else if (buyer?.countyId) params.set("countyId", buyer.countyId);
    else if (typeof buyer?.lat === "number" && typeof buyer?.lng === "number") {
      params.set("lat", String(buyer.lat));
      params.set("lng", String(buyer.lng));
    }
    if (activeItemType) params.set("itemType", activeItemType);
    if (inStockOnly) params.set("inStockOnly", "true");
    if (currentSort) params.set("sort", currentSort);
    if (expandFullSearch) params.set("expand", "full");
    params.set("minResults", "8");
    params.set("limit", "60");

    try {
      const [res, comparisons] = await Promise.all([
        apiFetch(`/api/platform/search/products?${params.toString()}`, { signal })
          .catch((err) => { if (err?.name === "AbortError") throw err; return null; }),
        allowComparisons ? readComparisons() : Promise.resolve({ data: [], categories: [] }),
      ]);
      if (signal.aborted) return;
      const regularLoaded = Boolean(res?.ok && res.data?.success);
      const payload = regularLoaded ? res.data : {};
      const summary = payload.rippleSummary || {};
      if (summary.origin?.name && buyer && !buyer.locationId) {
        saveBuyerLocation({
          locationId: summary.origin.id,
          locationName: summary.origin.name,
          countyId: summary.origin.countyId,
          countyName: summary.origin.countyName,
          constituencyName: summary.origin.constituencyName,
        });
      }

      const regular = Array.isArray(payload.results) ? payload.results : [];
      const itemsList = mixMarketplaceRows(regular, comparisonRows(comparisons, q, buyer, category), currentSort);
      if (!regularLoaded && !itemsList.length) throw Error("Search temporarily unavailable");
      if (statusEl) {
        const count = itemsList.length;
        const locPart = buyer?.locationName ? " near " + buyer.locationName : " across Kenya";
        const label = category ? " in " + category.label : "";
        const searchLabel = q ? " for “" + q + "”" : "";
        statusEl.textContent =
          count > 0
            ? count + (count === 1 ? " listing" : " listings") + searchLabel + label + locPart
            : "No matching listings" + searchLabel + label + locPart;
        if (!regularLoaded) statusEl.textContent += " (other listings temporarily unavailable)";
      }

      // Did-you-mean banner
      const didYouMeanEl = document.getElementById("marketplace-did-you-mean");
      if (didYouMeanEl) {
        if (payload.didYouMean && payload.didYouMean.toLowerCase() !== lastQuery.toLowerCase()) {
          didYouMeanEl.innerHTML = `Showing spelling-corrected matches for <button type="button" data-mp-action="pick-suggestion" data-term="${escapeHtml(payload.didYouMean)}" class="font-extrabold text-emerald-700 underline">${escapeHtml(payload.didYouMean)}</button>`;
          didYouMeanEl.classList.remove("hidden");
        } else {
          didYouMeanEl.classList.add("hidden");
          didYouMeanEl.innerHTML = "";
        }
      }

      // Keep ripple progression silent in the background
      if (trailEl) {
        trailEl.innerHTML = "";
        trailEl.classList.add("hidden");
      }

      // Expand nationwide button if wider matches exist
      const expandBtn = document.getElementById("marketplace-expand-nationwide-btn");
      if (expandBtn) {
        expandBtn.classList.toggle("hidden", !payload.hasMoreNationalMatches);
      }

      if (itemsList.length === 0) {
        mixedResults = [];
        gridEl.innerHTML = renderOnboardingEmptyProductsState(q || category?.label, buyer);
        if (typeof renderIcons === "function") renderIcons();
        return;
      }

      mixedResults = itemsList;
      shownCount = catalogPageSize;
      renderMixedMarketplaceGrid();
      if (typeof renderIcons === "function") renderIcons();
    } catch (err) {
      if (signal.aborted || err?.name === "AbortError") return;
      if (statusEl) {
        statusEl.textContent = "Search could not load. Please try again.";
      }
      mixedResults = [];
      gridEl.innerHTML = '<div class="col-span-full text-center py-6 text-sm text-slate-600">Could not load listings. Try searching again.</div>';
      if (typeof renderIcons === "function") renderIcons();
    }
  };

  function eventIsInside(ev, el) {
    if (!el) return false;
    if (typeof ev.composedPath === "function" && ev.composedPath().includes(el)) {
      return true;
    }
    return Boolean(ev.target && el.contains(ev.target));
  }

  // Delegated marketplace search & discovery UI actions + outside-click closing
  document.addEventListener("click", (ev) => {
    const actionBtn = ev.target?.closest?.("[data-mp-action]");
    if (actionBtn) {
      const action = actionBtn.dataset.mpAction;
      if (action === "retry-counties") {
        void window.retryLoadMarketplaceCounties();
        return;
      }
      if (action === "select-county") {
        window.selectMarketplaceCounty(actionBtn.dataset.countyId || "");
        return;
      }
      if (action === "select-buyer-location") {
        try {
          const parsed = JSON.parse(actionBtn.dataset.loc || "null");
          if (parsed) window.selectMarketplaceBuyerLocation(parsed);
        } catch {}
        return;
      }
      if (action === "pick-suggestion") {
        window.pickMarketplaceSuggestion(actionBtn.dataset.term || "");
        return;
      }
      if (action === "clear-query") {
        window.clearMarketplaceQuery();
        return;
      }
      if (action === "open-onboard") {
        if (typeof toggleDrawer === "function") toggleDrawer("onboard-modal", true);
        return;
      }
      if (action === "quick-add") {
        ev.stopPropagation();
        try {
          const parsed = JSON.parse(actionBtn.dataset.item || "null");
          if (parsed && typeof window.quickAddMarketplaceItem === "function") {
            window.quickAddMarketplaceItem(parsed);
          }
        } catch {}
        return;
      }
    }

    const qvCard = ev.target?.closest?.("[data-mp-quick-view]");
    if (qvCard && typeof window.openMarketplaceQuickView === "function") {
      window.openMarketplaceQuickView(qvCard.dataset.mpQuickView || "", "");
      return;
    }

    const sugBox = document.getElementById("marketplace-suggest-dropdown");
    const searchWrap = document.getElementById("marketplace-search-input-wrap");
    if (sugBox && searchWrap && !eventIsInside(ev, searchWrap)) {
      sugBox.classList.add("hidden");
    }
    const locPanel = document.getElementById("marketplace-location-panel");
    const locWrap = document.getElementById("marketplace-location-selector-wrap");
    const isExternalTrigger = Boolean(ev.target?.closest?.("[data-opens-location-panel]"));
    if (locPanel && locWrap && !isExternalTrigger && !eventIsInside(ev, locWrap)) {
      locPanel.classList.add("hidden");
    }
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    const qvCard = ev.target?.closest?.("[data-mp-quick-view]");
    if (!qvCard) return;
    ev.preventDefault();
    if (typeof window.openMarketplaceQuickView === "function") {
      window.openMarketplaceQuickView(qvCard.dataset.mpQuickView || "", "");
    }
  });

  document.addEventListener(
    "error",
    (ev) => {
      const img = ev.target;
      if (img instanceof HTMLImageElement && img.dataset.mpBrokenArtwork === "1") {
        if (typeof replaceBrokenItemMediaWithArtwork === "function") {
          replaceBrokenItemMediaWithArtwork(img);
        }
      }
    },
    true
  );

  window.addEventListener("DOMContentLoaded", () => {
    selectedBuyerLocation = loadSavedBuyerLocation();
    syncLocationPillUI();
    syncMarketplaceScope();
    void loadGlobalCategories();
    document.getElementById("marketplace-show-more-btn")?.addEventListener("click", () => {
      shownCount += catalogPageSize;
      renderMixedMarketplaceGrid();
    });
    if (document.documentElement.dataset.storefront !== "true" && document.documentElement.dataset.platformView !== "stores") {
      const initialQuery = new URLSearchParams(window.location.search).get("q")?.trim() || "";
      window.runMarketplaceProductSearch(initialQuery || undefined);
    }
  });
})();
