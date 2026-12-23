(() => {
  const listEl = document.getElementById("comparison-admin-list");
  const form = document.getElementById("comparison-product-form");
  const offersEl = document.getElementById("comparison-offers-editor");
  if (!listEl || !form || !offersEl) return;

  let products = [];
  let categories = [];
  let counties = [];
  let managedLocations = [];
  let offerLocationListIndex = 0;
  let comparisonImageUpload = Promise.resolve(true);
  let activeTab = "catalog";
  let selectedStatus = "ALL";
  let selectedCategory = "ALL";
  let selectedSort = "UPDATED_DESC";
  let viewMode = "grid";
  try {
    const savedView = window.localStorage.getItem("store254_comp_view_mode");
    if (savedView === "list" || savedView === "grid") viewMode = savedView;
  } catch { /* ignore storage errors */ }

  const errorEl = document.getElementById("comparison-form-error");
  const input = (id) => document.getElementById(id);

  const safeImage = (value) => {
    try {
      const url = new URL(value, window.location.origin);
      return ["https:", "http:"].includes(url.protocol) ? url.href : "";
    } catch { return ""; }
  };

  const safeHttpUrl = (value) => {
    const raw = String(value || "").trim();
    if (!raw) return "";
    try {
      const url = new URL(raw);
      return ["https:", "http:"].includes(url.protocol) ? url.href : "";
    } catch { return ""; }
  };

  const setText = (id, value) => {
    const el = input(id);
    if (el) el.textContent = String(value);
  };

  function slugifyFilterKey(label) {
    let key = String(label || "")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^[^a-z]+/, "")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40);
    return key || "filter";
  }

  function refreshIcons() {
    if (window.lucide?.createIcons) window.lucide.createIcons();
  }

  function switchComparisonTab(tab, options = {}) {
    activeTab = ["catalog", "editor", "categories"].includes(tab) ? tab : "catalog";
    document.querySelectorAll("[data-comparison-tab]").forEach((btn) => {
      const isMatch = btn.dataset.comparisonTab === activeTab;
      btn.classList.toggle("is-active", isMatch);
      btn.setAttribute("aria-selected", String(isMatch));
    });
    const panels = {
      catalog: input("comparison-panel-catalog"),
      editor: input("comparison-panel-editor"),
      categories: input("comparison-panel-categories"),
    };
    Object.entries(panels).forEach(([key, panel]) => {
      if (panel) panel.hidden = key !== activeTab;
    });
    if (options.scrollToSection) {
      input("product-comparisons")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    refreshIcons();
  }

  function syncViewModeUI() {
    listEl.classList.toggle("is-list-view", viewMode === "list");
    document.querySelectorAll("[data-comparison-view]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.comparisonView === viewMode);
    });
  }

  function updateComparisonStats() {
    const total = products.length;
    const published = products.filter((p) => p.status === "PUBLISHED").length;
    const draft = products.filter((p) => p.status === "DRAFT").length;
    const archived = products.filter((p) => p.status === "ARCHIVED").length;
    const featured = products.filter((p) => Boolean(p.isFeatured)).length;
    const totalOffers = products.reduce((sum, p) => sum + (Array.isArray(p.offers) ? p.offers.length : 0), 0);

    // Sidebar badge
    setText("sidebar-comparison-count", total.toLocaleString("en-KE"));

    // Overview snapshot strip
    setText("overview-comp-total", total.toLocaleString("en-KE"));
    setText("overview-comp-published", published.toLocaleString("en-KE"));
    setText("overview-comp-drafts", draft.toLocaleString("en-KE"));
    setText("overview-comp-offers", totalOffers.toLocaleString("en-KE"));

    // Section KPI cards
    setText("comparison-stat-total", total.toLocaleString("en-KE"));
    setText("comparison-stat-published", published.toLocaleString("en-KE"));
    setText("comparison-stat-featured", featured > 0 ? `${featured} featured on home` : "Visible to shoppers");
    setText("comparison-stat-drafts", (draft + archived).toLocaleString("en-KE"));
    setText("comparison-stat-draft-breakdown", `${draft} draft · ${archived} archived`);
    setText("comparison-stat-offers", totalOffers.toLocaleString("en-KE"));
    setText("comparison-stat-categories", `${categories.length} categor${categories.length === 1 ? "y" : "ies"} configured`);

    // Subtab & filter badges
    setText("comparison-count", total);
    setText("comparison-category-count", categories.length);
    setText("comp-filter-count-all", total);
    setText("comp-filter-count-published", published);
    setText("comp-filter-count-draft", draft);
    setText("comp-filter-count-archived", archived);
    setText("comp-filter-count-featured", featured);
  }

  function updateOfferEditorLabels() {
    const rows = [...offersEl.querySelectorAll(".comparison-offer-row")];
    rows.forEach((row, idx) => {
      const titleSpan = row.querySelector(".offer-row-index");
      if (titleSpan) titleSpan.textContent = String(idx + 1);
    });
    const countLabel = input("comparison-offer-editor-count");
    if (countLabel) {
      countLabel.textContent = `${rows.length} seller${rows.length === 1 ? "" : "s"}`;
    }
    updateEditorPricePreview();
  }

  function updateEditorPricePreview() {
    const box = input("comparison-editor-price-preview");
    if (!box) return;
    const market = Number(input("comparison-market-price")?.value || 0);
    const prices = [...offersEl.querySelectorAll('[data-offer="price"]')]
      .map((el) => Number(el.value || 0))
      .filter((val) => Number.isFinite(val) && val > 0);
    if (!prices.length && !market) {
      box.hidden = true;
      return;
    }
    const lowest = prices.length ? Math.min(...prices) : 0;
    const highest = prices.length ? Math.max(...prices) : 0;
    let html = "";
    if (lowest > 0) {
      html += `<div>Best offer: <strong>${escapeHtml(money(lowest))}</strong>${highest > lowest ? ` – ${escapeHtml(money(highest))}` : ""}</div>`;
    }
    if (market > 0 && lowest > 0) {
      const pct = Math.round(((market - lowest) / market) * 100);
      if (pct > 0) html += `<div><strong>${pct}% below</strong> KES ${market.toLocaleString("en-KE")} market benchmark</div>`;
      else if (pct < 0) html += `<div><strong>${Math.abs(pct)}% above</strong> KES ${market.toLocaleString("en-KE")} market benchmark</div>`;
      else html += `<div>Matches market benchmark (${escapeHtml(money(market))})</div>`;
    } else if (market > 0) {
      html += `<div>Market benchmark: <strong>${escapeHtml(money(market))}</strong></div>`;
    }
    box.innerHTML = html;
    box.hidden = false;
  }

  function setOfferCoverageUI(row) {
    const fields = row.querySelector("[data-offer-location-fields]");
    if (fields) fields.hidden = row.querySelector('[data-offer="coverage"]')?.value !== "LOCAL";
  }

  async function loadOfferLocations(row, countyId, selectedLocationId = "", query = "") {
    const search = row.querySelector('[data-offer="locationQuery"]');
    const list = row.querySelector("datalist[data-offer-location-options]");
    const selectedId = row.querySelector('[data-offer="locationId"]');
    if (!search || !list || !selectedId) return;
    selectedId.value = selectedLocationId;
    if (!selectedLocationId) selectedId.dataset.locationName = "";
    if (!countyId) { list.replaceChildren(); selectedId.value = ""; return; }
    try {
      const response = await fetch(`/api/platform/locations/towns?countyId=${encodeURIComponent(countyId)}&q=${encodeURIComponent(query)}&limit=100`, { credentials: "same-origin" });
      const data = await response.json();
      row._savedOfferLocations = data.locations || [];
      list.replaceChildren();
      for (const location of data.locations || []) {
        const id = location.locationId || location.id;
        if (!id) continue;
        const option = document.createElement("option");
        option.value = [location.name || location.locationName, location.constituencyName].filter(Boolean).join(", ");
        list.append(option);
      }
      const selected = row._savedOfferLocations.find((location) => (location.locationId || location.id) === selectedLocationId);
      if (selected) {
        search.value = [selected.name || selected.locationName, selected.constituencyName].filter(Boolean).join(", ");
        selectedId.dataset.locationName = selected.name || selected.locationName || "";
      } else if (query) search.value = query;
    } catch { /* County-only coverage remains available when town lookup is offline. */ }
  }

  async function loadOfferCounties(row, selectedCountyId = "", selectedLocationId = "") {
    const countyInput = row.querySelector('[data-offer="countyName"]');
    const countyIdInput = row.querySelector('[data-offer="countyId"]');
    if (!countyInput || !countyIdInput) return;
    const selectedCounty = counties.find((county) => county.id === selectedCountyId);
    countyIdInput.value = selectedCountyId;
    countyIdInput.dataset.countyName = selectedCounty?.name || "";
    countyInput.value = selectedCounty?.name || "";
    await loadOfferLocations(row, selectedCountyId, selectedLocationId);
  }

  function refreshOfferCountyOptions() {
    const list = input("comparison-counties-options");
    if (list) list.innerHTML = counties.map((county) => `<option value="${escapeHtml(county.name)}"></option>`).join("");
  }

  async function ensureComparisonCounties() {
    if (!counties.length) {
      try {
        const response = await fetch("/api/platform/locations/counties", { credentials: "same-origin" });
        const data = await response.json();
        if (response.ok && Array.isArray(data.counties)) { counties = data.counties; refreshOfferCountyOptions(); }
      } catch { /* ignore */ }
    }
    for (const row of offersEl.querySelectorAll(".comparison-offer-row")) {
      const countyId = row.querySelector('[data-offer="countyId"]')?.value || "";
      const locationId = row.querySelector('[data-offer="locationId"]')?.value || "";
      await loadOfferCounties(row, countyId, locationId);
    }
  }

  async function loadComparisonLocationConstituencies(countyId, selectedConstituencyId = "") {
    const search = input("comparison-location-constituency");
    const idInput = input("comparison-location-constituency-id");
    const list = input("comparison-constituency-options");
    if (!search || !idInput || !list) return;
    idInput.value = selectedConstituencyId;
    if (!countyId) { list.replaceChildren(); idInput.value = ""; search.value = ""; return; }
    try {
      const response = await fetch(`/api/platform/locations/constituencies?countyId=${encodeURIComponent(countyId)}`, { credentials: "same-origin" });
      const data = await response.json();
      const constituencies = data.constituencies || [];
      search._constituencies = constituencies;
      list.innerHTML = constituencies.map((item) => `<option value="${escapeHtml(item.name)}"></option>`).join("");
      const selected = constituencies.find((item) => item.id === selectedConstituencyId);
      search.value = selected?.name || "";
      idInput.dataset.constituencyName = selected?.name || "";
    } catch { list.replaceChildren(); }
  }

  async function loadManagedComparisonLocations(query = "") {
    const list = input("comparison-location-list");
    if (!list) return;
    list.innerHTML = '<p class="table-message">Loading saved locations…</p>';
    const result = await platformApiFetch(`/locations?q=${encodeURIComponent(query.trim())}`);
    if (!result.ok || !Array.isArray(result.data.data)) {
      list.innerHTML = '<p class="table-message">Could not load saved locations.</p>';
      return;
    }
    managedLocations = result.data.data;
    list.innerHTML = managedLocations.length ? managedLocations.map((location) => `
      <article class="comparison-location-item">
        <div>
          <strong>${escapeHtml(location.name)}<span class="comparison-location-kind">${escapeHtml(String(location.kind || "").replaceAll("_", " ").toLowerCase())}</span></strong>
          <span>${escapeHtml(location.constituencyName)}, ${escapeHtml(location.countyName)}</span>
        </div>
        <button type="button" class="row-action is-subtle" data-location-edit="${escapeHtml(location.id)}"><i data-lucide="pencil"></i><span>Edit</span></button>
      </article>
    `).join("") : '<p class="table-message">No matching saved locations.</p>';
    refreshIcons();
  }

  function resetManagedComparisonLocation() {
    input("comparison-location-form")?.reset();
    input("comparison-location-id").value = "";
    input("comparison-location-county").value = "";
    input("comparison-location-county-id").value = "";
    input("comparison-location-constituency").value = "";
    input("comparison-location-constituency-id").value = "";
    input("comparison-constituency-options").replaceChildren();
    const saveBtn = input("comparison-location-save");
    if (saveBtn) saveBtn.innerHTML = '<i data-lucide="check"></i><span>Save location</span>';
    refreshIcons();
  }

  function addOffer(offer = {}) {
    const coverage = offer.coverage || (offer.offerType === "PHYSICAL" ? "LOCAL" : "GLOBAL");
    const row = document.createElement("div");
    const locationOptionsId = `comparison-offer-locations-${++offerLocationListIndex}`;
    row.className = "comparison-offer-row";
    row.innerHTML = `
      <div class="offer-row-heading">
        <span class="offer-row-title"><span class="offer-row-index">1</span>Seller offer</span>
        <button type="button" class="comparison-remove-offer"><i data-lucide="trash-2" style="width:.75rem;height:.75rem;"></i>Remove</button>
      </div>
      <label><span>Shop or website name</span><input data-offer="sellerName" maxlength="120" value="${escapeHtml(offer.sellerName || "")}" placeholder="e.g. Avechi Kenya"></label>
      <label><span>Price (KES)</span><input data-offer="price" type="number" min="1" step="1" inputmode="numeric" value="${offer.price ? escapeHtml(offer.price) : ""}" placeholder="Price at this seller"></label>
      <label><span>Available from</span><select data-offer="offerType"><option value="ONLINE" ${offer.offerType === "ONLINE" ? "selected" : ""}>Online store</option><option value="PHYSICAL" ${offer.offerType === "PHYSICAL" ? "selected" : ""}>Physical shop</option><option value="BOTH" ${offer.offerType === "BOTH" ? "selected" : ""}>Online &amp; physical</option></select></label>
      <label><span>Product condition</span><select data-offer="condition">${["UNSPECIFIED","NEW","REFURBISHED","USED"].map(v => `<option value="${v}" ${(offer.condition || "UNSPECIFIED") === v ? "selected" : ""}>${v.charAt(0) + v.slice(1).toLowerCase()}</option>`).join("")}</select></label>
      <label><span>Delivery</span><select data-offer="delivery">${[["UNSPECIFIED","Unspecified"],["YES","Available"],["NO","Not available"]].map(([v,label]) => `<option value="${v}" ${(offer.delivery || "UNSPECIFIED") === v ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <label><span>Availability</span><select data-offer="coverage"><option value="GLOBAL" ${coverage === "GLOBAL" ? "selected" : ""}>Country wide</option><option value="LOCAL" ${coverage === "LOCAL" ? "selected" : ""}>Specific county or town</option></select></label>
      <div data-offer-location-fields class="offer-location-fields offer-full"><label><span>County</span><input data-offer="countyName" type="search" list="comparison-counties-options" autocomplete="off" placeholder="Type to search counties" value="${escapeHtml(offer.countyName || "")}"><input data-offer="countyId" type="hidden" value="${escapeHtml(offer.countyId || "")}"></label><label><span>Town or area (optional)</span><input data-offer="locationQuery" type="search" list="${locationOptionsId}" autocomplete="off" maxlength="120" placeholder="e.g. Starehe, CBD or choose a saved location" value="${escapeHtml(offer.locationName || "")}"><datalist id="${locationOptionsId}" data-offer-location-options></datalist><input data-offer="locationId" type="hidden" value="${escapeHtml(offer.locationId || "")}" data-location-name="${escapeHtml(offer.locationName || "")}"></label></div>
      <label class="offer-full"><span>Product page URL</span><input data-offer="productUrl" type="url" maxlength="2048" value="${escapeHtml(offer.productUrl || "")}" placeholder="https://shop.example/product"></label>
      <label><span>Shop address</span><input data-offer="address" maxlength="240" value="${escapeHtml(offer.address || "")}" placeholder="Town, mall or street"></label>
      <label><span>Shop phone (optional)</span><input data-offer="contactPhone" maxlength="32" value="${escapeHtml(offer.contactPhone || "")}" placeholder="0712 345 678"></label>`;
    offersEl.append(row);
    setOfferCoverageUI(row);
    updateOfferEditorLabels();
    refreshIcons();
    void loadOfferCounties(row, offer.countyId || "", offer.locationId || "");
  }

  function offerData() {
    return [...offersEl.querySelectorAll(".comparison-offer-row")].map((row) => {
      const get = (key) => row.querySelector(`[data-offer="${key}"]`)?.value?.trim() || "";
      return {
        sellerName: get("sellerName"),
        price: Number(get("price")),
        offerType: get("offerType"),
        delivery: get("delivery"),
        condition: get("condition"),
        coverage: get("coverage"),
        countyId: get("countyId") || null,
        countyName: row.querySelector('[data-offer="countyId"]')?.dataset.countyName || counties.find((county) => county.id === get("countyId"))?.name || null,
        locationId: get("locationId") || null,
        locationName: row.querySelector('[data-offer="locationId"]')?.dataset.locationName || get("locationQuery") || null,
        productUrl: get("productUrl") || null,
        address: get("address") || null,
        contactPhone: get("contactPhone") || null,
      };
    }).filter((offer) => offer.sellerName || offer.price || offer.productUrl || offer.address || offer.contactPhone);
  }

  function readComparisonImages(product = null) {
    let values = product?.imageUrls;
    if (typeof values === "string") { try { values = JSON.parse(values); } catch { values = []; } }
    if (!Array.isArray(values) || !values.length) values = product?.imageUrl ? [product.imageUrl] : [];
    return values.filter((value) => typeof value === "string" && value.trim()).slice(0, 5);
  }

  function updateComparisonImagePreview(images) {
    const wrap = input("comparison-image-preview-wrap");
    const urls = (Array.isArray(images) ? images : images ? [images] : []).slice(0, 5);
    input("comparison-image").value = urls[0] || "";
    input("comparison-image-urls").value = JSON.stringify(urls);
    setText("comparison-photo-count", `${urls.length} / 5`);
    if (!wrap) return;
    wrap.replaceChildren();
    wrap.hidden = urls.length === 0;
    urls.forEach((url, index) => {
      const item = document.createElement("div");
      item.className = "comparison-image-preview-item";
      const image = document.createElement("img");
      image.src = safeImage(url);
      image.alt = `Comparison product photo ${index + 1}`;
      if (index === 0) {
        const badge = document.createElement("span");
        badge.className = "comparison-photo-primary-badge";
        badge.textContent = "Cover";
        item.append(badge);
      }
      const actions = document.createElement("div");
      actions.className = "comparison-photo-actions";
      if (index > 0) {
        const promote = document.createElement("button");
        promote.type = "button";
        promote.textContent = "Cover";
        promote.title = "Set as cover photo";
        promote.addEventListener("click", () => {
          const next = [url, ...urls.filter((_, i) => i !== index)];
          updateComparisonImagePreview(next);
        });
        actions.append(promote);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "is-remove";
      remove.textContent = "Remove";
      remove.addEventListener("click", () => updateComparisonImagePreview(urls.filter((_, i) => i !== index)));
      actions.append(remove);
      item.append(image, actions);
      wrap.append(item);
    });
  }

  function resetForm() {
    form.reset();
    comparisonImageUpload = Promise.resolve(true);
    input("comparison-id").value = "";
    input("comparison-status").value = "DRAFT";
    input("comparison-featured").checked = false;
    input("comparison-category").value = "";
    input("comparison-product-attributes").replaceChildren();
    input("comparison-image-file").value = "";
    updateComparisonImagePreview([]);
    setText("comparison-editor-title", "Create a product card");
    setText("comparison-editor-tab-label", "Add Product");
    const saveBtn = input("comparison-save-button");
    if (saveBtn) saveBtn.innerHTML = '<i data-lucide="check"></i><span>Save product</span>';
    const banner = input("comparison-editing-banner");
    if (banner) banner.hidden = true;
    const liveLink = input("comparison-editing-live-link");
    if (liveLink) liveLink.hidden = true;
    offersEl.replaceChildren();
    addOffer();
    errorEl.hidden = true;
    updateEditorPricePreview();
    refreshIcons();
  }

  function getFilteredAndSortedProducts() {
    const query = (input("comparison-search")?.value || "").trim().toLowerCase();
    const categoryNameMap = new Map(categories.map((c) => [c.id, c.name]));

    const filtered = products.filter((product) => {
      if (selectedStatus === "FEATURED" && !product.isFeatured) return false;
      if (selectedStatus !== "ALL" && selectedStatus !== "FEATURED" && product.status !== selectedStatus) return false;
      if (selectedCategory !== "ALL") {
        if (selectedCategory === "NONE" && product.categoryId) return false;
        if (selectedCategory !== "NONE" && product.categoryId !== selectedCategory) return false;
      }
      if (!query) return true;
      const catName = categoryNameMap.get(product.categoryId) || "";
      const offerText = (product.offers || [])
        .flatMap((o) => [o.sellerName, o.countyName, o.locationName, o.address, o.offerType])
        .filter(Boolean)
        .join(" ");
      const haystack = [product.title, product.description, product.slug, catName, offerText].filter(Boolean).join(" ").toLowerCase();
      return haystack.includes(query);
    });

    const lowestPrice = (product) => {
      const prices = (product.offers || []).map((o) => Number(o.price) || 0).filter((v) => v > 0);
      return prices.length ? Math.min(...prices) : Infinity;
    };

    const ts = (val) => {
      const d = new Date(val);
      return Number.isNaN(d.getTime()) ? 0 : d.getTime();
    };

    return [...filtered].sort((a, b) => {
      if (selectedSort === "OFFERS_DESC") return (b.offers?.length || 0) - (a.offers?.length || 0);
      if (selectedSort === "PRICE_ASC") return lowestPrice(a) - lowestPrice(b);
      if (selectedSort === "PRICE_DESC") {
        const pa = lowestPrice(a);
        const pb = lowestPrice(b);
        return (pb === Infinity ? -1 : pb) - (pa === Infinity ? -1 : pa);
      }
      if (selectedSort === "TITLE_ASC") return String(a.title || "").localeCompare(String(b.title || ""));
      return ts(b.updatedAt || b.createdAt) - ts(a.updatedAt || a.createdAt);
    });
  }

  function renderOfferMiniRow(offer) {
    const typeLabel = offer.offerType === "ONLINE" ? "Online" : offer.offerType === "PHYSICAL" ? "Shop" : "Both";
    const typeClass = offer.offerType === "ONLINE" ? "is-online" : offer.offerType === "PHYSICAL" ? "is-physical" : "";
    const locParts = offer.coverage === "LOCAL"
      ? [offer.locationName, offer.countyName].filter(Boolean).join(", ")
      : "Country wide";
    const safeLink = safeHttpUrl(offer.productUrl);
    const telHref = typeof sanitizeTelHref === "function" ? sanitizeTelHref(offer.contactPhone) : "";
    return `
      <div class="comparison-offer-mini-row">
        <span class="comparison-offer-mini-name" title="${escapeHtml(offer.sellerName)}">${escapeHtml(offer.sellerName)}</span>
        <span class="comparison-offer-mini-price">${escapeHtml(money(offer.price))}</span>
        <div class="comparison-offer-mini-meta">
          <span>Condition: ${escapeHtml(offer.condition || "UNSPECIFIED")} · Delivery: ${offer.delivery === "YES" ? "Available" : offer.delivery === "NO" ? "Not available" : "Unspecified"}</span>
          <span class="offer-type-dot ${typeClass}">${typeLabel}</span>
          <span>${escapeHtml(locParts || "Country wide")}</span>
          ${safeLink ? `<a href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer">Link ↗</a>` : ""}
          ${telHref ? `<a href="${escapeHtml(telHref)}">${escapeHtml(offer.contactPhone)}</a>` : (offer.contactPhone ? `<span>${escapeHtml(offer.contactPhone)}</span>` : "")}
        </div>
      </div>
    `;
  }

  function productCardMarkup(product, categoryMap) {
    const images = readComparisonImages(product);
    const image = images[0] ? safeImage(images[0]) : "";
    const offers = Array.isArray(product.offers) ? product.offers : [];
    const prices = offers.map((o) => Number(o.price) || 0).filter((v) => v > 0);
    const lowest = prices.length ? Math.min(...prices) : 0;
    const highest = prices.length ? Math.max(...prices) : 0;
    const market = Number(product.marketPrice) || 0;
    const status = ["PUBLISHED", "DRAFT", "ARCHIVED"].includes(product.status) ? product.status : "DRAFT";
    const statusLabel = { PUBLISHED: "Published", DRAFT: "Draft", ARCHIVED: "Archived" }[status];
    const catName = categoryMap.get(product.categoryId) || "Uncategorized";
    const liveUrl = status === "PUBLISHED" && product.slug ? `/compare/${encodeURIComponent(product.slug)}` : "";

    let diffHtml = "";
    if (lowest > 0 && market > 0) {
      const pct = Math.round(((market - lowest) / market) * 100);
      if (pct > 0) diffHtml = `<span class="price-diff-pill is-below">↓ ${pct}% below market</span>`;
      else if (pct < 0) diffHtml = `<span class="price-diff-pill is-above">↑ ${Math.abs(pct)}% above market</span>`;
      else diffHtml = `<span class="price-diff-pill is-even">At benchmark</span>`;
    }

    const rangeText = highest > lowest
      ? `Range: ${escapeHtml(money(lowest))} – ${escapeHtml(money(highest))}
      : offers.length > 0 ? ${offers.length} seller${offers.length === 1 ? "" : "s"} listed` : "No seller offers yet";

    const priceBoxHtml = `
      <div class="comparison-price-box">
        <div class="comparison-best-price">
          <small>${offers.length ? "Best seller price" : "Seller pricing"}</small>
          <strong>${lowest > 0 ? escapeHtml(money(lowest)) : "No offers"}</strong>
        </div>
        <div class="comparison-market-price">
          <small>Market benchmark</small>
          <span class="${lowest > 0 && market > lowest ? "" : "no-strike"}">${market > 0 ? escapeHtml(money(market)) : "—"}</span>
        </div>
        <div class="comparison-diff-row">
          <span>${rangeText}</span>
          ${diffHtml}
        </div>
      </div>
    `;

    const offersSummaryHtml = offers.length > 0
      ? `<div class="comparison-offers-summary">
          <details class="comparison-offers-details">
            <summary>
              <span class="offers-sum-left"><i data-lucide="store"></i>${offers.length} seller offer${offers.length === 1 ? "" : "s"}</span>
              <i data-lucide="chevron-down" class="offers-chevron"></i>
            </summary>
            <div class="comparison-offers-mini-list">
              ${offers.map(renderOfferMiniRow).join("")}
            </div>
          </details>
        </div>`
      : `<div class="comparison-offers-summary"><div style="font-size:.68rem;color:var(--text-subtle);padding:.35rem .6rem;border:1px dashed #d5e1d9;border-radius:.6rem;text-align:center;">No sellers added — add an offer to publish</div></div>`;

    const toggleTarget = status === "PUBLISHED" ? "DRAFT" : "PUBLISHED";
    const toggleLabel = status === "PUBLISHED" ? "Unpublish" : "Publish";
    const toggleTitle = status === "PUBLISHED" ? "Move to Draft" : "Publish live";

    return `
      <article class="comparison-post-card">
        <div class="comparison-post-media">
          ${image
            ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(product.title)}" loading="lazy">`
            : `<div class="comparison-post-media-placeholder"><i data-lucide="image-off"></i><span>No photo</span></div>`}
          <div class="comparison-media-top-badges">
            <span class="status-badge status-${status.toLowerCase()}"><i class="status-dot"></i>${statusLabel}</span>
            ${product.isFeatured ? '<span class="comparison-featured-chip"><i data-lucide="star"></i>Featured</span>' : ""}
          </div>
          ${images.length > 1 ? `<span class="comparison-photo-count"><i data-lucide="images"></i>${images.length}</span>` : ""}
        </div>

        <div class="comparison-post-body">
          <div class="comparison-post-header">
            <div class="comparison-post-meta-top">
              <span class="comparison-category-pill">${escapeHtml(catName)}</span>
              ${viewMode === "list" ? `<span class="status-badge status-${status.toLowerCase()}"><i class="status-dot"></i>${statusLabel}</span>` : ""}
              ${viewMode === "list" && product.isFeatured ? '<span class="comparison-featured-chip"><i data-lucide="star"></i>Featured</span>' : ""}
            </div>
            <h4 class="comparison-post-title">
              ${liveUrl ? `<a href="${escapeHtml(liveUrl)}" target="_blank" rel="noopener">${escapeHtml(product.title)}</a>` : escapeHtml(product.title)}
            </h4>
            ${product.description ? `<p class="comparison-post-desc">${escapeHtml(product.description)}</p>` : ""}
          </div>

          ${priceBoxHtml}
          ${offersSummaryHtml}
        </div>

        <div class="comparison-post-footer">
          <span class="comparison-post-date">Updated ${escapeHtml(formatDate(product.updatedAt || product.createdAt))}</span>
          <div class="comparison-post-actions">
            ${liveUrl ? `<a class="row-action is-link" href="${escapeHtml(liveUrl)}" target="_blank" rel="noopener" title="Open live comparison page" aria-label="Open live comparison page"><i data-lucide="external-link"></i></a>` : ""}
            <button type="button" class="row-action ${status === "PUBLISHED" ? "is-subtle" : "is-approve"}" data-comparison-toggle-status="${escapeHtml(product.id)}" data-target-status="${toggleTarget}" title="${toggleTitle}">${toggleLabel}</button>
            <button type="button" class="row-action is-billing" data-comparison-edit="${escapeHtml(product.id)}" title="Edit product"><i data-lucide="pencil"></i><span>Edit</span></button>
            <button type="button" class="row-action is-delete" data-comparison-delete="${escapeHtml(product.id)}" aria-label="Delete ${escapeHtml(product.title)}" title="Delete product"><i data-lucide="trash-2"></i></button>
          </div>
        </div>
      </article>
    `;
  }

  function renderProducts() {
    updateComparisonStats();
    syncViewModeUI();
    const visible = getFilteredAndSortedProducts();
    setText("comparison-visible-count", `${visible.length} of ${products.length} posted`);

    if (!products.length) {
      listEl.innerHTML = `
        <div class="comparison-empty-card">
          <span class="comparison-empty-icon"><i data-lucide="scale"></i></span>
          <strong>No comparison products posted yet</strong>
          <p>Post your first product with seller offers and a market benchmark so shoppers can compare prices across Kenya.</p>
          <button type="button" class="modal-btn primary btn-with-icon" data-empty-add-product><i data-lucide="plus"></i><span>Post first product</span></button>
        </div>
      `;
      refreshIcons();
      return;
    }

    if (!visible.length) {
      listEl.innerHTML = `
        <div class="comparison-empty-card">
          <span class="comparison-empty-icon"><i data-lucide="search-x"></i></span>
          <strong>No matching comparison products</strong>
          <p>Try clearing your search query or switching category and status filters.</p>
          <button type="button" class="modal-btn secondary" data-empty-clear-filters>Clear filters</button>
        </div>
      `;
      refreshIcons();
      return;
    }

    const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
    listEl.innerHTML = visible.map((product) => productCardMarkup(product, categoryMap)).join("");
    refreshIcons();
  }

  // ── Visual Category Filter Builder ──
  function addFilterBuilderRow(def = {}) {
    const host = input("comparison-filter-builder");
    if (!host) return;
    const row = document.createElement("div");
    row.className = "filter-builder-row";
    const type = ["text", "number", "select", "boolean"].includes(def.type) ? def.type : "select";
    const opts = Array.isArray(def.options) ? def.options.join(", ") : "";
    row.innerHTML = `
      <label><span>Filter label</span><input data-fb="label" type="text" maxlength="80" value="${escapeHtml(def.label || "")}" placeholder="e.g. Brand"></label>
      <label><span>Type</span><select data-fb="type"><option value="select" ${type === "select" ? "selected" : ""}>Dropdown</option><option value="text" ${type === "text" ? "selected" : ""}>Text</option><option value="number" ${type === "number" ? "selected" : ""}>Number</option><option value="boolean" ${type === "boolean" ? "selected" : ""}>Yes / No</option></select></label>
      <button type="button" class="filter-row-remove" title="Remove filter" aria-label="Remove filter"><i data-lucide="x"></i></button>
      <label class="filter-options-field" ${type === "select" ? "" : "hidden"}><span>Options (comma separated)</span><input data-fb="options" type="text" value="${escapeHtml(opts)}" placeholder="Samsung, Apple, Xiaomi"></label>
    `;
    row.dataset.fbKey = def.key || "";
    host.append(row);
    syncJsonFromFilterBuilder();
    refreshIcons();
  }

  function readFiltersFromBuilder() {
    const host = input("comparison-filter-builder");
    if (!host) return [];
    const seen = new Set();
    return [...host.querySelectorAll(".filter-builder-row")].map((row) => {
      const label = row.querySelector('[data-fb="label"]')?.value.trim() || "";
      const type = row.querySelector('[data-fb="type"]')?.value || "text";
      const rawOpts = row.querySelector('[data-fb="options"]')?.value || "";
      if (!label) return null;
      let key = row.dataset.fbKey && /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(row.dataset.fbKey)
        ? row.dataset.fbKey
        : slugifyFilterKey(label);
      if (seen.has(key)) {
        let i = 2;
        while (seen.has(`${key}_${i}`)) i += 1;
        key = `${key}_${i}`;
      }
      seen.add(key);
      row.dataset.fbKey = key;
      const options = type === "select"
        ? rawOpts.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 40)
        : [];
      return { key, label, type, options };
    }).filter(Boolean).slice(0, 12);
  }

  function syncJsonFromFilterBuilder() {
    const jsonEl = input("comparison-category-filters");
    if (!jsonEl) return;
    const filters = readFiltersFromBuilder();
    jsonEl.value = JSON.stringify(filters, null, 2);
  }

  function loadFilterBuilderFromArray(filters) {
    const host = input("comparison-filter-builder");
    if (!host) return;
    host.replaceChildren();
    (Array.isArray(filters) ? filters : []).forEach((def) => addFilterBuilderRow(def));
    syncJsonFromFilterBuilder();
  }

  function resetCategoryForm() {
    input("comparison-category-form")?.reset();
    input("comparison-category-id").value = "";
    setText("comparison-category-editor-title", "Create comparison category");
    loadFilterBuilderFromArray([]);
  }

  function renderCategories() {
    const select = input("comparison-category");
    const selected = select.value;
    select.innerHTML = '<option value="">No category</option>' + categories.map((category) => `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)}</option>`).join("");
    if (categories.some((category) => category.id === selected)) select.value = selected;

    const filterCat = input("comparison-filter-category");
    if (filterCat) {
      const prev = selectedCategory;
      filterCat.innerHTML = '<option value="ALL">All categories</option>'
        + categories.map((category) => `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)}</option>`).join("")
        + '<option value="NONE">Uncategorized</option>';
      filterCat.value = [...filterCat.options].some((opt) => opt.value === prev) ? prev : "ALL";
      selectedCategory = filterCat.value;
    }

    const list = input("comparison-category-list");
    if (list) {
      const counts = new Map();
      products.forEach((p) => {
        if (p.categoryId) counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1);
      });
      list.innerHTML = categories.map((category) => {
        const filters = Array.isArray(category.filters) ? category.filters : [];
        const prodCount = counts.get(category.id) || 0;
        return `
          <article class="comparison-category-card">
            <div class="comparison-category-card-top">
              <strong>${escapeHtml(category.name)}</strong>
              <div class="comparison-category-card-actions">
                <button type="button" class="row-action is-billing" data-category-edit="${escapeHtml(category.id)}"><i data-lucide="pencil"></i><span>Edit</span></button>
                <button type="button" class="row-action is-delete" data-category-delete="${escapeHtml(category.id)}" aria-label="Delete ${escapeHtml(category.name)}"><i data-lucide="trash-2"></i></button>
              </div>
            </div>
            <div class="comparison-category-chips">
              <span class="comparison-category-chip is-count">${prodCount} product${prodCount === 1 ? "" : "s"}</span>
              <span class="comparison-category-chip">${filters.length} filter${filters.length === 1 ? "" : "s"}</span>
              ${filters.map((f) => `<span class="comparison-category-chip">${escapeHtml(f.label)}</span>`).join("")}
            </div>
          </article>
        `;
      }).join("") || '<p class="table-message">No categories yet. Create one to organize products and enable shopper filters.</p>';
    }
    updateComparisonStats();
    refreshIcons();
  }

  function renderAttributeInputs(values = {}) {
    const host = input("comparison-product-attributes");
    host.replaceChildren();
    const category = categories.find((item) => item.id === input("comparison-category").value);
    for (const definition of category?.filters || []) {
      const label = document.createElement("label");
      const caption = document.createElement("span");
      caption.textContent = definition.label;
      let field;
      if (definition.type === "select") {
        field = document.createElement("select");
        field.innerHTML = '<option value="">Choose…</option>' + (definition.options || []).map((option) => `<option value="${escapeHtml(option)}">${escapeHtml(option)}</option>`).join("");
        field.value = values[definition.key] ?? "";
      } else if (definition.type === "boolean") {
        field = document.createElement("input");
        field.type = "checkbox";
        field.checked = Boolean(values[definition.key]);
      } else {
        field = document.createElement("input");
        field.type = definition.type === "number" ? "number" : "text";
        field.value = values[definition.key] ?? "";
      }
      field.dataset.productAttribute = definition.key;
      label.append(caption, field);
      host.append(label);
    }
  }

  function attributeData() {
    return Object.fromEntries([...input("comparison-product-attributes").querySelectorAll("[data-product-attribute]")].map((field) => [field.dataset.productAttribute, field.type === "checkbox" ? field.checked : field.type === "number" ? Number(field.value) : field.value.trim()]).filter(([, value]) => value !== ""));
  }

  function editProduct(product) {
    input("comparison-id").value = product.id;
    input("comparison-name").value = product.title || "";
    input("comparison-description").value = product.description || "";
    const images = readComparisonImages(product);
    updateComparisonImagePreview(images);
    input("comparison-market-price").value = product.marketPrice || "";
    input("comparison-image-file").value = "";
    input("comparison-status").value = product.status || "DRAFT";
    input("comparison-featured").checked = Boolean(product.isFeatured);
    input("comparison-category").value = product.categoryId || "";
    let attributes = {};
    try { attributes = JSON.parse(product.attributes || "{}"); } catch { attributes = {}; }
    renderAttributeInputs(attributes);
    setText("comparison-editor-title", `Edit ${product.title}`);
    setText("comparison-editor-tab-label", "Editing Product");
    const saveBtn = input("comparison-save-button");
    if (saveBtn) saveBtn.innerHTML = '<i data-lucide="check"></i><span>Save changes</span>';

    const banner = input("comparison-editing-banner");
    if (banner) banner.hidden = false;
    setText("comparison-editing-banner-text", `Editing: ${product.title}`);
    const liveLink = input("comparison-editing-live-link");
    if (liveLink) {
      if (product.status === "PUBLISHED" && product.slug) {
        liveLink.href = `/compare/${encodeURIComponent(product.slug)}`;
        liveLink.hidden = false;
      } else {
        liveLink.hidden = true;
      }
    }

    offersEl.replaceChildren();
    (product.offers || []).forEach((offer) => addOffer(offer));
    if (!product.offers?.length) addOffer();
    errorEl.hidden = true;
    updateOfferEditorLabels();
    switchComparisonTab("editor", { scrollToSection: true });
  }

  async function toggleProductStatus(product, targetStatus, button) {
    const cleanOffers = (product.offers || []).map((offer) => ({
      sellerName: offer.sellerName,
      price: Number(offer.price),
      offerType: offer.offerType,
      delivery: offer.delivery || "UNSPECIFIED",
      condition: offer.condition || "UNSPECIFIED",
      coverage: offer.coverage || (offer.offerType === "PHYSICAL" ? "LOCAL" : "GLOBAL"),
      countyId: offer.countyId || null,
      countyName: offer.countyName || null,
      locationId: offer.locationId || null,
      locationName: offer.locationName || null,
      productUrl: offer.productUrl || null,
      address: offer.address || null,
      contactPhone: offer.contactPhone || null,
    }));
    if (targetStatus === "PUBLISHED" && cleanOffers.length === 0) {
      showAdminToast("Add at least one seller offer before publishing.", true);
      editProduct(product);
      return;
    }
    let attributes = {};
    try { attributes = JSON.parse(product.attributes || "{}"); } catch { attributes = {}; }
    if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) attributes = {};
    const imageUrls = readComparisonImages(product);
    const payload = {
      title: product.title,
      description: product.description || "",
      categoryId: product.categoryId || null,
      attributes,
      imageUrl: imageUrls[0] || null,
      imageUrls,
      marketPrice: product.marketPrice ? Number(product.marketPrice) : null,
      status: targetStatus,
      isFeatured: Boolean(product.isFeatured),
      offers: cleanOffers,
    };
    button.disabled = true;
    const prevText = button.textContent;
    button.textContent = "Saving…";
    const result = await platformApiFetch(`/comparisons/${encodeURIComponent(product.id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    button.disabled = false;
    button.textContent = prevText;
    if (!result.ok || !result.data?.success) {
      if (result.status === 401) window.location.replace("./super-admin-login.html");
      showAdminToast(result.data?.error?.message || "Could not update status.", true);
      return;
    }
    await loadComparisonAdmin();
    showAdminToast(targetStatus === "PUBLISHED" ? `“${product.title}” is now live.` : `“${product.title}” moved to Draft.`);
  }

  async function loadComparisonSubmissions() {
    const container = input("comparison-submissions-list");
    if (!container) return;
    container.textContent = "Loading submissions…";
    const result = await platformApiFetch("/comparison-submissions");
    if (!result.ok || !Array.isArray(result.data.data)) {
      container.textContent = "Could not load submissions. Refresh to try again.";
      return;
    }
    const rows = result.data.data;
    if (!rows.length) { container.textContent = "No prices awaiting review."; return; }
    container.innerHTML = rows.map(row => {
      let offer;
      try { offer = JSON.parse(row.offerData); } catch { return ""; }
      const url = safeHttpUrl(offer.productUrl);
      return `<article class="comparison-section-card">
        <strong>${escapeHtml(row.productTitle)} · ${escapeHtml(offer.sellerName)}</strong>
        <p>${escapeHtml(money(offer.price))} · Condition: ${escapeHtml(offer.condition)} · Delivery: ${escapeHtml(offer.delivery)}</p>
        <p>Seller type: ${escapeHtml(offer.offerType)} · ${escapeHtml([offer.countyName, offer.locationName, offer.address, offer.contactPhone].filter(Boolean).join(" · "))}</p>
        <p>Contact: ${escapeHtml(row.contactEmail)}</p>
        ${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">View product page</a>` : ""}
        <div class="section-heading-actions">
          <button type="button" class="modal-btn primary" data-review-id="${escapeHtml(row.id)}" data-decision="APPROVE">Approve and publish</button>
          <button type="button" class="modal-btn secondary" data-review-id="${escapeHtml(row.id)}" data-decision="REJECT">Reject</button>
        </div>
      </article>`;
    }).join("");
  }

  input("comparison-submissions-list")?.addEventListener("click", async event => {
    const button = event.target.closest("[data-review-id]");
    if (!button) return;
    button.disabled = true;
    const result = await platformApiFetch("/comparison-submissions/" + encodeURIComponent(button.dataset.reviewId) + "/review", {
      method: "POST", body: JSON.stringify({ decision: button.dataset.decision })
    });
    if (!result.ok) {
      showAdminToast(result.data.error?.message || "Could not review submission.", true);
      button.disabled = false;
      return;
    }
    showAdminToast("Submission reviewed.");
    await loadComparisonAdmin();
  });

  async function loadComparisonAdmin() {

    listEl.innerHTML = '<p class="table-message" style="grid-column:1/-1;">Loading comparison products…</p>';
    const result = await platformApiFetch("/comparisons");
    if (!result.ok || !Array.isArray(result.data.data)) {
      if (result.status === 401) window.location.replace("./super-admin-login.html");
      throw new Error(result.data.error?.message || "Could not load comparison products.");
    }
    products = result.data.data;
    await loadComparisonSubmissions();
    await ensureComparisonCounties();
    const categoryResult = await platformApiFetch("/comparison-categories");
    if (categoryResult.ok && Array.isArray(categoryResult.data.data)) categories = categoryResult.data.data;
    renderCategories();
    renderProducts();
    if (input("comparison-location-search")?.value.trim()) await loadManagedComparisonLocations(input("comparison-location-search").value);
  }

  async function uploadComparisonImages(fileInput) {
    const files = Array.from(fileInput.files || []);
    if (!files.length) return true;
    const currentImages = readComparisonImages({ imageUrls: input("comparison-image-urls").value });
    if (currentImages.length + files.length > 5) {
      showAdminToast("A comparison product can have at most 5 photos.", true);
      fileInput.value = "";
      return false;
    }
    const optimizer = window.StoreMediaOptimizer;
    fileInput.disabled = true;
    input("comparison-save-button").disabled = true;
    showAdminToast(`Optimizing and uploading ${files.length} photo${files.length === 1 ? "" : "s"}…`);
    try {
      const uploads = await Promise.all(files.map(async (rawFile) => {
        const optimized = optimizer?.optimizeImageFileForUpload
          ? await optimizer.optimizeImageFileForUpload(rawFile, "product")
          : { file: rawFile };
        const payload = new FormData();
        payload.append("file", optimized.file || rawFile);
        const result = await platformApiFetch("/comparisons/media", { method: "POST", body: payload });
        if (!result.ok || !result.data?.success || !result.data?.data?.url) throw new Error(result.data.error?.message || "Could not upload a product photo.");
        return result.data.data.url;
      }));
      updateComparisonImagePreview([...currentImages, ...uploads]);
      showAdminToast(`Uploaded ${uploads.length} optimized photo${uploads.length === 1 ? "" : "s"}.`);
      return true;
    } catch (error) {
      showAdminToast(error.message || "Could not upload the product image.", true);
      return false;
    } finally {
      fileInput.value = "";
      fileInput.disabled = false;
      input("comparison-save-button").disabled = false;
    }
  }

  // ── Event Bindings ──
  document.querySelectorAll("[data-comparison-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchComparisonTab(btn.dataset.comparisonTab));
  });

  document.querySelectorAll("[data-comparison-status]").forEach((tab) => {
    tab.addEventListener("click", () => {
      selectedStatus = tab.dataset.comparisonStatus || "ALL";
      document.querySelectorAll("[data-comparison-status]").forEach((other) => other.classList.toggle("is-selected", other === tab));
      renderProducts();
    });
  });

  document.querySelectorAll("[data-comparison-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      viewMode = btn.dataset.comparisonView === "list" ? "list" : "grid";
      try { window.localStorage.setItem("store254_comp_view_mode", viewMode); } catch { /* ignore */ }
      renderProducts();
    });
  });

  input("comparison-search")?.addEventListener("input", renderProducts);
  input("comparison-filter-category")?.addEventListener("change", (event) => {
    selectedCategory = event.currentTarget.value || "ALL";
    renderProducts();
  });
  input("comparison-sort")?.addEventListener("change", (event) => {
    selectedSort = event.currentTarget.value || "UPDATED_DESC";
    renderProducts();
  });

  input("comparison-refresh-button")?.addEventListener("click", async (event) => {
    const btn = event.currentTarget;
    btn.disabled = true;
    try {
      await loadComparisonAdmin();
      showAdminToast("Comparison products refreshed.");
    } catch (error) {
      showAdminToast(error.message || "Could not refresh comparisons.", true);
    } finally {
      btn.disabled = false;
    }
  });

  input("comparison-new-button")?.addEventListener("click", () => {
    resetForm();
    switchComparisonTab("editor", { scrollToSection: true });
    input("comparison-name")?.focus();
  });
  input("overview-new-comparison-btn")?.addEventListener("click", () => {
    resetForm();
    switchComparisonTab("editor", { scrollToSection: true });
    input("comparison-name")?.focus();
  });
  input("overview-view-comparisons-btn")?.addEventListener("click", () => {
    switchComparisonTab("catalog");
  });
  input("comparison-back-to-list-btn")?.addEventListener("click", () => switchComparisonTab("catalog", { scrollToSection: true }));
  input("comparison-cancel-edit-button")?.addEventListener("click", () => {
    resetForm();
    switchComparisonTab("catalog", { scrollToSection: true });
  });
  input("comparison-reset-button")?.addEventListener("click", resetForm);
  input("comparison-market-price")?.addEventListener("input", updateEditorPricePreview);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorEl.hidden = true;
    if (!await comparisonImageUpload) {
      errorEl.textContent = "The image could not be uploaded. Please choose it again before saving.";
      errorEl.hidden = false;
      return;
    }
    const id = input("comparison-id").value;
    const priceValue = input("comparison-market-price").value;
    const payload = {
      title: input("comparison-name").value.trim(),
      description: input("comparison-description").value.trim(),
      categoryId: input("comparison-category").value || null,
      attributes: attributeData(),
      imageUrls: readComparisonImages({ imageUrls: input("comparison-image-urls").value }),
      imageUrl: input("comparison-image").value.trim() || null,
      marketPrice: priceValue ? Number(priceValue) : null,
      status: input("comparison-status").value,
      isFeatured: input("comparison-featured").checked,
      offers: offerData(),
    };
    const button = input("comparison-save-button");
    button.disabled = true;
    try {
      const result = await platformApiFetch(id ? `/comparisons/${encodeURIComponent(id)}` : "/comparisons", {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      if (!result.ok || !result.data.success) throw new Error(result.data.error?.message || "Could not save this product.");
      await loadComparisonAdmin();
      resetForm();
      switchComparisonTab("catalog", { scrollToSection: true });
      showAdminToast(id ? "Comparison product updated." : "Comparison product posted.");
    } catch (error) {
      errorEl.textContent = error.message || "Could not save this product.";
      errorEl.hidden = false;
    } finally {
      button.disabled = false;
    }
  });

  input("comparison-add-offer")?.addEventListener("click", () => addOffer());
  input("comparison-image-file")?.addEventListener("change", (event) => {
    comparisonImageUpload = uploadComparisonImages(event.currentTarget);
  });
  input("comparison-category")?.addEventListener("change", () => renderAttributeInputs());

  // Location management bindings
  input("comparison-location-county")?.addEventListener("change", (event) => {
    const county = counties.find((item) => item.name.toLowerCase() === event.currentTarget.value.trim().toLowerCase());
    input("comparison-location-county-id").value = county?.id || "";
    if (!county && event.currentTarget.value.trim()) showAdminToast("Choose a county from the suggestions.", true);
    input("comparison-location-constituency").value = "";
    input("comparison-location-constituency-id").value = "";
    void loadComparisonLocationConstituencies(county?.id || "");
  });
  input("comparison-location-constituency")?.addEventListener("change", (event) => {
    const search = event.currentTarget;
    const item = (search._constituencies || []).find((entry) => entry.name.toLowerCase() === search.value.trim().toLowerCase());
    input("comparison-location-constituency-id").value = item?.id || "";
    if (!item && search.value.trim()) showAdminToast("Choose a constituency from the suggestions.", true);
  });
  input("comparison-location-new")?.addEventListener("click", () => { resetManagedComparisonLocation(); input("comparison-location-name").focus(); });
  input("comparison-location-reset")?.addEventListener("click", resetManagedComparisonLocation);
  input("comparison-location-search")?.addEventListener("input", (event) => {
    window.clearTimeout(event.currentTarget._locationSearchTimer);
    event.currentTarget._locationSearchTimer = window.setTimeout(() => void loadManagedComparisonLocations(event.currentTarget.value), 220);
  });
  input("comparison-location-list")?.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-location-edit]");
    if (!button) return;
    const location = managedLocations.find((item) => item.id === button.dataset.locationEdit);
    if (!location) return;
    input("comparison-location-id").value = location.id;
    input("comparison-location-name").value = location.name;
    input("comparison-location-county").value = location.countyName;
    input("comparison-location-county-id").value = location.countyId;
    input("comparison-location-kind").value = location.kind;
    const saveBtn = input("comparison-location-save");
    if (saveBtn) saveBtn.innerHTML = '<i data-lucide="check"></i><span>Update location</span>';
    refreshIcons();
    await loadComparisonLocationConstituencies(location.countyId, location.constituencyId);
    input("comparison-location-form").scrollIntoView({ behavior: "smooth", block: "center" });
  });
  input("comparison-location-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const id = input("comparison-location-id").value;
    const payload = {
      name: input("comparison-location-name").value.trim(),
      countyId: input("comparison-location-county-id").value,
      constituencyId: input("comparison-location-constituency-id").value,
      kind: input("comparison-location-kind").value,
    };
    const result = await platformApiFetch(id ? `/locations/${encodeURIComponent(id)}` : "/locations", {
      method: id ? "PATCH" : "POST", body: JSON.stringify(payload),
    });
    if (!result.ok || !result.data?.success) { showAdminToast(result.data?.error?.message || "Could not save location.", true); return; }
    const search = input("comparison-location-search").value;
    resetManagedComparisonLocation();
    await loadManagedComparisonLocations(search);
    showAdminToast(id ? "Location updated." : "Location added to shopper locations.");
  });

  // Category & visual filter builder bindings
  input("comparison-add-filter-row")?.addEventListener("click", () => addFilterBuilderRow({ type: "select" }));
  input("comparison-filter-builder")?.addEventListener("input", (event) => {
    if (event.target.matches('[data-fb="label"]')) {
      const row = event.target.closest(".filter-builder-row");
      if (row && !row.dataset.lockedKey) row.dataset.fbKey = slugifyFilterKey(event.target.value);
    }
    syncJsonFromFilterBuilder();
  });
  input("comparison-filter-builder")?.addEventListener("change", (event) => {
    if (event.target.matches('[data-fb="type"]')) {
      const row = event.target.closest(".filter-builder-row");
      const optsField = row?.querySelector(".filter-options-field");
      if (optsField) optsField.hidden = event.target.value !== "select";
    }
    syncJsonFromFilterBuilder();
  });
  input("comparison-filter-builder")?.addEventListener("click", (event) => {
    const rm = event.target.closest(".filter-row-remove");
    if (!rm) return;
    rm.closest(".filter-builder-row")?.remove();
    syncJsonFromFilterBuilder();
  });
  input("comparison-category-filters")?.addEventListener("change", (event) => {
    try {
      const parsed = JSON.parse(event.currentTarget.value || "[]");
      if (Array.isArray(parsed)) loadFilterBuilderFromArray(parsed);
    } catch { /* ignore invalid JSON until submit */ }
  });
  input("comparison-category-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const id = input("comparison-category-id").value;
    let filters;
    const rawJson = input("comparison-category-filters").value.trim();
    if (rawJson) {
      try {
        filters = JSON.parse(rawJson);
        if (!Array.isArray(filters)) throw new Error();
      } catch {
        showAdminToast("Filters must be a valid JSON list of filter definitions.", true);
        return;
      }
    } else {
      filters = readFiltersFromBuilder();
    }
    const result = await platformApiFetch(id ? `/comparison-categories/${encodeURIComponent(id)}` : "/comparison-categories", {
      method: id ? "PATCH" : "POST",
      body: JSON.stringify({ name: input("comparison-category-name").value.trim(), filters }),
    });
    if (!result.ok || !result.data.success) {
      showAdminToast(result.data.error?.message || "Could not save category.", true);
      return;
    }
    resetCategoryForm();
    await loadComparisonAdmin();
    showAdminToast("Category saved.");
  });
  input("comparison-category-reset")?.addEventListener("click", resetCategoryForm);
  input("comparison-category-list")?.addEventListener("click", async (event) => {
    const edit = event.target.closest("[data-category-edit]");
    if (edit) {
      const category = categories.find((item) => item.id === edit.dataset.categoryEdit);
      if (!category) return;
      input("comparison-category-id").value = category.id;
      input("comparison-category-name").value = category.name;
      setText("comparison-category-editor-title", `Edit ${category.name}`);
      loadFilterBuilderFromArray(category.filters || []);
      input("comparison-category-name")?.focus();
      return;
    }
    const remove = event.target.closest("[data-category-delete]");
    if (remove) {
      const category = categories.find((item) => item.id === remove.dataset.categoryDelete);
      if (!await confirmDialog("Delete category?", `Delete “${category?.name || "this category"}”?`, true)) return;
      const result = await platformApiFetch(`/comparison-categories/${encodeURIComponent(remove.dataset.categoryDelete)}`, { method: "DELETE" });
      if (!result.ok || !result.data.success) {
        showAdminToast(result.data.error?.message || "Could not delete category.", true);
        return;
      }
      if (input("comparison-category-id").value === remove.dataset.categoryDelete) resetCategoryForm();
      await loadComparisonAdmin();
      showAdminToast("Category deleted.");
    }
  });

  // Offer editor delegation
  offersEl.addEventListener("click", (event) => {
    const remove = event.target.closest(".comparison-remove-offer");
    if (remove) {
      remove.closest(".comparison-offer-row")?.remove();
      updateOfferEditorLabels();
    }
  });
  offersEl.addEventListener("change", (event) => {
    const row = event.target.closest(".comparison-offer-row");
    if (!row) return;
    if (event.target.matches('[data-offer="coverage"]')) setOfferCoverageUI(row);
    if (event.target.matches('[data-offer="offerType"]')) {
      const coverage = row.querySelector('[data-offer="coverage"]');
      if (coverage) coverage.value = event.target.value === "PHYSICAL" ? "LOCAL" : "GLOBAL";
      setOfferCoverageUI(row);
    }
    if (event.target.matches('[data-offer="countyName"]')) {
      const county = counties.find((item) => item.name.toLowerCase() === event.target.value.trim().toLowerCase());
      const countyId = row.querySelector('[data-offer="countyId"]');
      countyId.value = county?.id || "";
      countyId.dataset.countyName = county?.name || "";
      row.querySelector('[data-offer="locationQuery"]').value = "";
      row.querySelector('[data-offer="locationId"]').value = "";
      row.querySelector('[data-offer="locationId"]').dataset.locationName = "";
      if (!county && event.target.value.trim()) showAdminToast("Choose a county from the suggestions.", true);
      void loadOfferLocations(row, county?.id || "");
    }
    if (event.target.matches('[data-offer="locationQuery"]')) {
      const search = event.target;
      const chosen = (row._savedOfferLocations || []).find((location) => [location.name || location.locationName, location.constituencyName].filter(Boolean).join(", ").toLowerCase() === search.value.trim().toLowerCase());
      const id = row.querySelector('[data-offer="locationId"]');
      id.value = chosen ? (chosen.locationId || chosen.id) : "";
      id.dataset.locationName = chosen?.name || chosen?.locationName || "";

    }
  });
  offersEl.addEventListener("input", (event) => {
    if (event.target.matches('[data-offer="price"]')) updateEditorPricePreview();
    if (!event.target.matches('[data-offer="locationQuery"]')) return;
    const row = event.target.closest(".comparison-offer-row");
    const countyId = row?.querySelector('[data-offer="countyId"]')?.value || "";
    if (!row || !countyId) return;
    row.querySelector('[data-offer="locationId"]').value = "";
    row.querySelector('[data-offer="locationId"]').dataset.locationName = "";
    window.clearTimeout(row._locationSearchTimer);
    row._locationSearchTimer = window.setTimeout(() => void loadOfferLocations(row, countyId, "", event.target.value.trim()), 220);
  });

  // Posted comparison products delegation
  listEl.addEventListener("click", async (event) => {
    if (event.target.closest("[data-empty-add-product]")) {
      resetForm();
      switchComparisonTab("editor", { scrollToSection: true });
      input("comparison-name")?.focus();
      return;
    }
    if (event.target.closest("[data-empty-clear-filters]")) {
      selectedStatus = "ALL";
      selectedCategory = "ALL";
      if (input("comparison-search")) input("comparison-search").value = "";
      if (input("comparison-filter-category")) input("comparison-filter-category").value = "ALL";
      document.querySelectorAll("[data-comparison-status]").forEach((btn) => btn.classList.toggle("is-selected", btn.dataset.comparisonStatus === "ALL"));
      renderProducts();
      return;
    }
    const toggleBtn = event.target.closest("[data-comparison-toggle-status]");
    if (toggleBtn) {
      const product = products.find((item) => item.id === toggleBtn.dataset.comparisonToggleStatus);
      const targetStatus = toggleBtn.dataset.targetStatus;
      if (product && targetStatus) await toggleProductStatus(product, targetStatus, toggleBtn);
      return;
    }
    const edit = event.target.closest("[data-comparison-edit]");
    if (edit) {
      const product = products.find((item) => item.id === edit.dataset.comparisonEdit);
      if (product) editProduct(product);
      return;
    }
    const remove = event.target.closest("[data-comparison-delete]");
    if (!remove) return;
    const product = products.find((item) => item.id === remove.dataset.comparisonDelete);
    if (!product || !await confirmDialog("Delete comparison product?", `Delete “${product.title}” and all its seller offers?`, true)) return;
    remove.disabled = true;
    const result = await platformApiFetch(`/comparisons/${encodeURIComponent(product.id)}`, { method: "DELETE" });
    if (!result.ok || !result.data.success) {
      showAdminToast(result.data.error?.message || "Could not delete this product.", true);
      remove.disabled = false;
      return;
    }
    if (input("comparison-id").value === product.id) resetForm();
    await loadComparisonAdmin();
    showAdminToast("Comparison product deleted.");
  });

  window.loadComparisonAdmin = loadComparisonAdmin;
  resetForm();
  resetCategoryForm();
  syncViewModeUI();
})();
