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

  let selectedStatus = "ALL";
  let selectedCategory = "ALL";
  let selectedSort = "UPDATED_DESC";
  let catalogPage = 1;
  const pageSize = 20;
  const comparisonBase = "#product-comparisons";
  let dataReady = false;
  let categoriesReady = false;
  let dataError = "";
  let editorKey = null;
  let currentRoute;
  let loadingComparisonAdmin;
  let pendingModelRequest;
  let reviewingSubmission = false;
  const staleReviewedProducts = new Set();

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


  function openComparisonPage(path = "") {
    const target = comparisonBase + path;
    if (window.location.hash !== target) window.location.hash = target;
  }

  function applyComparisonRoute() {
    const hash = window.location.hash;
    const inside = hash === comparisonBase || hash.startsWith(comparisonBase + "/");
    const route = inside ? hash.slice(comparisonBase.length) : "";
    const editMatch = /^\/edit\/([^/]+)$/.exec(route);
    const isNew = route === "/new";
    const tab = editMatch || isNew ? "editor"
      : route === "/submissions" ? "submissions"
      : route === "/reviews" ? "reviews"
      : route === "/categories" ? "categories"
      : route === "/tools" ? "tools" : "catalog";
    ["catalog", "editor", "submissions", "reviews", "categories", "tools"].forEach((name) => {
      input(`comparison-panel-${name}`).hidden = tab !== name;
    });
    input("comparison-page-nav").hidden = tab === "editor";
    input("comparison-new-button").hidden = tab !== "catalog";
    input("comparison-refresh-button").hidden = tab === "editor" || tab === "reviews";
    document.querySelectorAll("[data-comparison-page-link]").forEach((link) => {
      const active = link.dataset.comparisonPageLink === tab;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    const heading = input("comparison-page-heading");
    heading.textContent = { catalog: "Product catalog", editor: isNew ? "Add product" : "Edit product",
      submissions: "Seller price submissions", reviews: "Customer reviews", categories: "Categories & filters", tools: "Import & agent connections" }[tab];
    setText("comparison-page-summary", { catalog: "Manage comparison products, benchmark prices, and seller offers.",
      editor: "Update this item's details, photos, and seller offers.",
      submissions: "Verify seller prices before they appear on live comparisons.",
      reviews: "Review product experiences before making them public.",
      categories: "Organize the catalog and define shopper filters.",
      tools: "Import draft products or manage your agent connections." }[tab]);
    if (tab !== "editor") {
      editorKey = null;
    } else {
      const notice = input("comparison-editor-route-status");
      let id;
      try { id = editMatch ? decodeURIComponent(editMatch[1]) : null; } catch { id = ""; }
      const product = id ? products.find((item) => item.id === id) : null;
      const copy = !dataReady || !categoriesReady ? (dataError || "Loading the product editor…")
        : (!isNew && staleReviewedProducts.has(id)) ? "This product has changed. Return to the catalog and choose Refresh before editing."
        : (!isNew && !product) ? "This product could not be found. Return to the catalog and choose an item." : "";
      notice.hidden = !copy;
      notice.textContent = copy;
      form.hidden = Boolean(copy);
      if (copy) {
        input("comparison-editing-banner").hidden = true;
      } else if (editorKey !== route) {
        editorKey = route;
        if (product) editProduct(product);
        else { resetForm(); if (pendingModelRequest) { const row=pendingModelRequest; pendingModelRequest=null; input("comparison-name").value=row.title||""; input("comparison-brand").value=row.brand||""; input("comparison-model").value=row.model||""; input("comparison-variant").value=row.variant||""; const category=categories.find(c=>String(c.name).toLowerCase()===String(row.category).toLowerCase()); if(category){input("comparison-category").value=category.id;renderAttributeInputs();} } }
      }
    }
    if (inside && currentRoute !== undefined && currentRoute !== hash) heading.focus({ preventScroll: true });
    currentRoute = hash;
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
      <label><span>Current price (KES)</span><input data-offer="price" type="number" min="1" step="1" inputmode="numeric" value="${offer.price ? escapeHtml(offer.price) : ""}" placeholder="Price at this seller"></label>
      <label><span>Seller’s original price (optional)</span><input data-offer="originalPrice" type="number" min="1" max="100000000" step="1" value="${escapeHtml(offer.originalPrice ?? "")}" placeholder="Only if shown on this listing"></label>
      <label><span>Date both prices were checked</span><input data-offer="originalPriceCheckedOn" type="date" value="${escapeHtml(offer.originalPriceCheckedOn || "")}"></label>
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
        originalPrice: get("originalPrice") ? Number(get("originalPrice")) : null,
        originalPriceCheckedOn: get("originalPriceCheckedOn") || null,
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

  const comparisonImageNames = new Map();

  function comparisonImageLabel(url, index) {
    if (comparisonImageNames.has(url)) return comparisonImageNames.get(url);
    const icecat = /^\/api\/platform\/comparisons\/icecat-image\/[A-Za-z0-9_-]{1,64}\/(\d{1,20})-[a-f0-9]{64}$/.exec(url);
    if (icecat) {
      const title = input("comparison-name").value.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,100) || "product";
      return title + "-photo-" + icecat[1];
    }
    const named = /^\/api\/media\/platform\/comparison-([a-z0-9-]+)-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(jpg|png|webp)$/i.exec(url);
    return named ? `${named[1]}.${named[2]}` : `Photo ${index + 1}`;
  }

  async function loadComparisonImageNames(images, productId) {
    const urls = images.filter((url) => url.startsWith("/api/media/platform/comparison-") && !comparisonImageNames.has(url));
    if (!urls.length) return;
    const result = await platformApiFetch("/comparisons/media/names", {
      method: "POST", body: JSON.stringify({ urls }),
    });
    if (!result.ok || !Array.isArray(result.data?.data) || input("comparison-id").value !== productId) return;
    for (const entry of result.data.data) {
      if (urls.includes(entry?.url) && typeof entry.name === "string") comparisonImageNames.set(entry.url, entry.name);
    }
    updateComparisonImagePreview(readComparisonImages({ imageUrls: input("comparison-image-urls").value }));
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
      const caption = document.createElement("span");
      caption.className = "comparison-photo-filename";
      caption.textContent = comparisonImageLabel(url, index);
      caption.title = caption.textContent;
      item.append(image, caption, actions);
      wrap.append(item);
    });
  }

  const privateIcecatPath = (id) => "/comparisons/" + encodeURIComponent(id) + "/icecat-gallery";
  const privateIcecatImage = (id, asset) => superAdminApiBase + "/api/platform/admin" + privateIcecatPath(id) + "/" + encodeURIComponent(asset);
  function clearIcecatPreview() {
    const panel = input("comparison-icecat-preview");
    if (!panel) return;
    panel.hidden = true;
    input("comparison-icecat-images").replaceChildren();
  }
  async function loadIcecatPreview(product) {
    clearIcecatPreview();
    if (!product.brand || !product.model) return;
    const result = await platformApiFetch(privateIcecatPath(product.id));
    if (input("comparison-id").value !== product.id || !result.ok || !Array.isArray(result.data?.data) || !result.data.data.length) return;
    const panel = input("comparison-icecat-preview");
    const wrap = input("comparison-icecat-images");
    for (const {assetId} of result.data.data) {
      if (!/^\d{1,20}$/.test(assetId)) continue;
      const item = document.createElement("div");
      item.className = "comparison-image-preview-item";
      const img = document.createElement("img");
      img.src = privateIcecatImage(product.id, assetId);
      img.alt = "Icecat product photo";
      img.loading = "lazy";
      item.append(img); wrap.append(item);
    }
    panel.hidden = wrap.childElementCount === 0;
  }

  function resetForm() {
    clearIcecatPreview();
    form.reset();
    comparisonImageUpload = Promise.resolve(true);
    comparisonImageNames.clear();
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


  function productRowMarkup(product, categoryMap) {
    const offers = Array.isArray(product.offers) ? product.offers : [];
    const prices = offers.map((offer) => Number(offer.price)).filter((price) => price > 0);
    const best = prices.length ? money(Math.min(...prices)) : "—";
    const status = ["PUBLISHED", "DRAFT", "ARCHIVED"].includes(product.status) ? product.status : "DRAFT";
    const statusLabel = { PUBLISHED: "Published", DRAFT: "Draft", ARCHIVED: "Archived" }[status];
    const category = categoryMap.get(product.categoryId) || "Uncategorized";
    const editUrl = comparisonBase + "/edit/" + encodeURIComponent(product.id);
    const liveUrl = status === "PUBLISHED" && product.slug ? "/compare/" + encodeURIComponent(product.slug) : "";
    const imageUrl = readComparisonImages(product)[0];
    const image = imageUrl ? safeImage(imageUrl) : "";
    const staged = !image && product.brand && product.model && product.brand.toLowerCase() === "epson" ? privateIcecatImage(product.id, "cover") : "";
    const title = escapeHtml(product.title);
    return `
      <tr>
        <th scope="row">
          <a class="admin-product-title" href="${escapeHtml(editUrl)}">
            ${image ? `<img src="${escapeHtml(image)}" alt="" loading="lazy">` : staged ? `<img data-icecat-thumb src="${escapeHtml(staged)}" alt="" loading="lazy">` : '<span class="admin-product-thumb-empty" aria-hidden="true"><i data-lucide="image"></i></span>'}
            <span>${title}</span>
          </a>
        </th>
        <td>${escapeHtml(category)}</td>
        <td><span class="status-badge status-${status.toLowerCase()}"><i class="status-dot"></i>${statusLabel}</span>
          ${product.isFeatured ? '<span class="admin-product-featured">Featured</span>' : ""}</td>
        <td class="admin-product-price">${escapeHtml(best)}</td>
        <td>${offers.length}</td>
        <td>${escapeHtml(formatDate(product.updatedAt || product.createdAt))}</td>
        <td>
          <div class="admin-product-actions">
            <a class="row-action is-billing" href="${escapeHtml(editUrl)}" aria-label="Edit ${title}">Edit</a>
            ${liveUrl ? `<a class="row-action is-link" href="${escapeHtml(liveUrl)}" target="_blank" rel="noopener" aria-label="View live: ${title}">View</a>` : ""}
            <button type="button" class="row-action ${status === "PUBLISHED" ? "is-subtle" : "is-approve"}"
              data-comparison-toggle-status="${escapeHtml(product.id)}" data-target-status="${status === "PUBLISHED" ? "DRAFT" : "PUBLISHED"}">${status === "PUBLISHED" ? "Unpublish" : "Publish"}</button>
            <button type="button" class="row-action is-delete" data-comparison-delete="${escapeHtml(product.id)}" aria-label="Delete ${title}" title="Delete product"><i data-lucide="trash-2"></i></button>
          </div>
        </td>
      </tr>`;
  }

  function renderProducts() {
    updateComparisonStats();
    const visible = getFilteredAndSortedProducts();
    const pages = Math.max(1, Math.ceil(visible.length / pageSize));
    catalogPage = Math.min(Math.max(catalogPage, 1), pages);
    const start = (catalogPage - 1) * pageSize;
    setText("comparison-visible-count", visible.length
      ? `${start + 1}–${Math.min(start + pageSize, visible.length)} of ${visible.length} matching` : "0 matching");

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
    listEl.innerHTML = `
      <div class="admin-product-table-scroll" tabindex="0" role="region" aria-label="Scrollable comparison product table">
        <table class="admin-product-table">
          <caption class="admin-table-sr-only">Comparison products</caption>
          <thead><tr><th scope="col">Product</th><th scope="col">Category</th><th scope="col">Status</th>
            <th scope="col">Best price</th><th scope="col">Offers</th><th scope="col">Updated</th><th scope="col">Actions</th></tr></thead>
          <tbody>${visible.slice(start, start + pageSize).map((product) => productRowMarkup(product, categoryMap)).join("")}</tbody>
        </table>
      </div>
      <nav class="admin-table-pagination" aria-label="Catalog pagination">
        <button type="button" class="modal-btn secondary" data-catalog-step="-1" ${catalogPage === 1 ? "disabled" : ""}>Previous</button>
        <span aria-live="polite">Page ${catalogPage} of ${pages}</span>
        <button type="button" class="modal-btn secondary" data-catalog-step="1" ${catalogPage === pages ? "disabled" : ""}>Next</button>
      </nav>`;
    listEl.querySelectorAll("[data-icecat-thumb]").forEach(img => {
      const fallback = () => {
        const empty = document.createElement("span");
        empty.className = "admin-product-thumb-empty";
        empty.setAttribute("aria-hidden", "true");
        img.replaceWith(empty);
      };
      img.addEventListener("error", fallback, {once:true});
      if (img.complete && !img.naturalWidth) fallback();
    });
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
    input("comparison-brand").value = product.brand || "";
    input("comparison-model").value = product.model || "";
    input("comparison-variant").value = product.variant || "";
    input("comparison-description").value = product.description || "";
    const images = readComparisonImages(product);
    comparisonImageNames.clear();
    updateComparisonImagePreview(images);
    void loadComparisonImageNames(images, product.id);
    void loadIcecatPreview(product);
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
    refreshIcons();
  }

  async function toggleProductStatus(product, targetStatus, button) {
    const cleanOffers = (product.offers || []).map((offer) => ({
      sellerName: offer.sellerName,
      price: Number(offer.price),
      originalPrice: offer.originalPrice ?? null,
      originalPriceCheckedOn: offer.originalPriceCheckedOn ?? null,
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
      openComparisonPage("/edit/" + encodeURIComponent(product.id));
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

  async function loadComparisonProductRequests() {
    const container = input("comparison-product-requests-list");
    if (!container) return;
    container.textContent = "Loading new-model requests.";
    const result = await platformApiFetch("/comparison-product-requests");
    if (!result.ok || !Array.isArray(result.data?.data)) { container.textContent = "Could not load requests. Refresh to try again."; return; }
    container.replaceChildren();
    if (!result.data.data.length) { container.textContent = "No new product requests awaiting review."; return; }
    for (const row of result.data.data) {
      const card = document.createElement("article");
      card.className = "comparison-section-card";
      const lines = [row.title, [row.brand,row.model,row.variant,row.category].filter(Boolean).join(" · "), [row.sellerName,money(row.price),row.condition,row.delivery].filter(Boolean).join(" · "),[row.location,row.phone,row.contactEmail].filter(Boolean).join(" · ")];
      lines.forEach((value,i) => { const line=document.createElement(i===0?"strong":"p");line.textContent=value;card.append(line); });
      const url=safeHttpUrl(row.productUrl);
      if(url){const link=document.createElement("a");link.href=url;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Seller listing (verify model first)";card.append(link);}
      const instruction=document.createElement("p");instruction.textContent="Verify the exact model and seller offer. Create a draft if needed, then select the matching catalog product. Linking alone does not publish this submitted offer.";card.append(instruction);
      const select=document.createElement("select");select.setAttribute("aria-label","Matching catalog product");select.append(new Option("Select an exact match",""));
      const choices=products.filter(p=>p.status==="DRAFT"||p.status==="PUBLISHED").sort((a,b)=>String(a.title).localeCompare(String(b.title)));
      for(const p of choices)select.append(new Option(p.title+" ["+p.status+"]",p.id));
      card.append(select);
      const actions=document.createElement("div");actions.className="section-heading-actions";
      const review=async (decision)=>{if(decision==="APPROVE"&&!select.value){showAdminToast("Choose the verified matching product first.",true);return;}approve.disabled=reject.disabled=true;const body=decision==="APPROVE"?{decision,productId:select.value}:{decision};const response=await platformApiFetch("/comparison-product-requests/"+encodeURIComponent(row.id)+"/review",{method:"POST",body:JSON.stringify(body)});if(!response.ok){showAdminToast(response.data?.error?.message||"Could not review request.",true);approve.disabled=reject.disabled=false;return;}showAdminToast(decision==="APPROVE"?"Product request linked; seller offer still requires verification.":"Request rejected.");await loadComparisonProductRequests();};
      const approve=document.createElement("button");approve.type="button";approve.className="modal-btn primary";approve.textContent="Link verified product";approve.addEventListener("click",()=>review("APPROVE"));
      const reject=document.createElement("button");reject.type="button";reject.className="modal-btn secondary";reject.textContent="Reject";reject.addEventListener("click",()=>review("REJECT"));const prepare=document.createElement("button");prepare.type="button";prepare.className="modal-btn secondary";prepare.textContent="Prepare a new draft";prepare.addEventListener("click",()=>{pendingModelRequest=row;openComparisonPage("/new");});actions.append(prepare,approve,reject);card.append(actions);container.append(card);
    }
  }

  function updateSubmissionCount(container) {
    const count = container.querySelectorAll("[data-submission-id]").length;
    const summary = container.querySelector("[data-submission-count]");
    if (summary) summary.textContent = count ? `${count} ${count === 1 ? "price" : "prices"} awaiting review.` : "No prices awaiting review.";
  }

  async function loadComparisonSubmissions() {
    const container = input("comparison-submissions-list");
    if (!container) return;
    container.textContent = "Loading submissions…";
    const result = await platformApiFetch("/comparison-submissions");
    if (!result.ok || !Array.isArray(result.data?.data)) {
      container.textContent = "Could not load submissions. Refresh to try again.";
      return;
    }
    const rows = result.data.data;
    if (!rows.length) { container.textContent = "No prices awaiting review."; return; }
    container.innerHTML = '<p data-submission-count></p>' + rows.map(row => {
      const cardStart = `<article class="comparison-section-card" data-submission-id="${escapeHtml(row.id)}" data-submission-product="${escapeHtml(row.productId)}">`;
      let offer;
      try { offer = JSON.parse(row.offerData); } catch { offer = null; }
      if (!offer || typeof offer !== "object" || !offer.sellerName || !Number.isFinite(offer.price)) {
        return cardStart + '<p>Submission data is incomplete. Refresh or contact support before reviewing.</p></article>';
      }
      const url = safeHttpUrl(offer.productUrl);
      return `${cardStart}
        <strong>${escapeHtml(row.productTitle)} · ${escapeHtml(offer.sellerName)}</strong>
        <p>${escapeHtml(money(offer.price))} · Condition: ${escapeHtml(offer.condition)} · Delivery: ${escapeHtml(offer.delivery)}</p>
        ${offer.originalPrice ? `<p>Seller’s listed original: <s>${escapeHtml(money(offer.originalPrice))}</s> · checked ${escapeHtml(offer.originalPriceCheckedOn || "unknown")}</p>` : ""}
        <p>Seller type: ${escapeHtml(offer.offerType)} · ${escapeHtml([offer.countyName, offer.locationName, offer.address, offer.contactPhone].filter(Boolean).join(" · "))}</p>
        <p>Contact: ${escapeHtml(row.contactEmail)}</p>
        ${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">View product page</a>` : ""}
        <div class="section-heading-actions">
          <button type="button" class="modal-btn primary" data-review-id="${escapeHtml(row.id)}" data-decision="APPROVE">Approve and publish</button>
          <button type="button" class="modal-btn secondary" data-review-id="${escapeHtml(row.id)}" data-decision="REJECT">Reject</button>
        </div>
      </article>`;
    }).join("");
    updateSubmissionCount(container);
  }

  async function refreshReviewedProduct(productId) {
    staleReviewedProducts.add(productId);
    const activeEditor = comparisonBase + "/edit/" + encodeURIComponent(productId);
    if (window.location.hash === activeEditor) {
      editorKey = null;
      applyComparisonRoute();
    }
    const latest = await platformApiFetch("/comparisons?productId=" + encodeURIComponent(productId));
    const rows = latest.data?.data;
    if (!latest.ok || !Array.isArray(rows) || rows.length !== 1 || rows[0].id !== productId) return false;
    const index = products.findIndex(product => product.id === productId);
    if (index < 0) return false;
    products[index] = rows[0];
    staleReviewedProducts.delete(productId);
    renderProducts();
    applyComparisonRoute();
    return true;
  }

  input("comparison-submissions-list")?.addEventListener("click", async event => {
    const button = event.target.closest("[data-review-id]");
    if (!button || reviewingSubmission) return;
    if (loadingComparisonAdmin) {
      showAdminToast("Wait for the catalog to finish loading, then review the submission.", true);
      return;
    }
    const card = button.closest("[data-submission-id]");
    if (!card) return;
    const container = event.currentTarget;
    const productId = card.dataset.submissionProduct;
    const decision = button.dataset.decision;
    const buttons = card.querySelectorAll("[data-review-id]");
    const refresh = input("comparison-refresh-button");
    reviewingSubmission = true;
    buttons.forEach(item => { item.disabled = true; });
    if (refresh) refresh.disabled = true;
    try {
      const result = await platformApiFetch("/comparison-submissions/" + encodeURIComponent(button.dataset.reviewId) + "/review", {
        method: "POST", body: JSON.stringify({ decision })
      });
      if (!result.ok || !result.data?.success) {
        showAdminToast(result.data?.error?.message || "Could not review submission.", true);
        if (result.status === 404 || result.status === 409) {
          if (productId) await refreshReviewedProduct(productId);
          await loadComparisonSubmissions();
        }
        return;
      }
      card.remove();
      updateSubmissionCount(container);
      const updated = decision !== "APPROVE" || await refreshReviewedProduct(productId);
      showAdminToast(updated ? "Submission reviewed." : "Submission approved. Refresh the catalog before editing this product.", !updated);
    } finally {
      reviewingSubmission = false;
      buttons.forEach(item => { item.disabled = false; });
      if (refresh) refresh.disabled = false;
    }
  });


  function loadComparisonAdmin() {
    if (loadingComparisonAdmin) return loadingComparisonAdmin;
    loadingComparisonAdmin = (async () => {
      void loadComparisonSubmissions().catch(() => {
        input("comparison-submissions-list").textContent = "Could not load submissions. Refresh to try again.";
      });
      if (!dataReady) listEl.innerHTML = '<p class="table-message">Loading comparison products…</p>';
      try {
        const [result, categoryResult] = await Promise.all([
          platformApiFetch("/comparisons"), platformApiFetch("/comparison-categories"), ensureComparisonCounties(),
        ]);
        if (!result.ok || !Array.isArray(result.data.data)) {
          if (result.status === 401) window.location.replace("./super-admin-login.html");
          throw new Error(result.data.error?.message || "Could not load comparison products.");
        }
        products = result.data.data;
        staleReviewedProducts.clear();
        dataReady = true;
        void loadComparisonProductRequests();
        if (categoryResult.ok && Array.isArray(categoryResult.data.data)) {
          categories = categoryResult.data.data;
          categoriesReady = true;
          dataError = "";
        } else {
          dataError = "Could not load comparison categories. Use the top-bar refresh to try again.";
        }
        renderCategories();
        renderProducts();
        applyComparisonRoute();
        const query = input("comparison-location-search")?.value.trim();
        if (query) await loadManagedComparisonLocations(query);
      } catch (error) {
        dataError = error.message || "Could not load the catalog. Refresh to try again.";
        if (!dataReady) {
          listEl.innerHTML = '<p class="table-message">Could not load the catalog. Use Refresh to retry.</p>';
          setText("comparison-visible-count", "Unavailable");
        }
        applyComparisonRoute();
        throw error;
      }
    })().finally(() => { loadingComparisonAdmin = null; });
    return loadingComparisonAdmin;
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
        payload.append("file", optimized.file || rawFile, rawFile.name);
        const result = await platformApiFetch("/comparisons/media", { method: "POST", body: payload });
        if (!result.ok || !result.data?.success || !result.data?.data?.url) throw new Error(result.data.error?.message || "Could not upload a product photo.");
        const { url, originalName } = result.data.data;
        comparisonImageNames.set(url, originalName || rawFile.name);
        return url;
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
  document.querySelectorAll("[data-comparison-status]").forEach((tab) => {
    tab.addEventListener("click", () => {
      selectedStatus = tab.dataset.comparisonStatus || "ALL";
      catalogPage = 1;
      document.querySelectorAll("[data-comparison-status]").forEach((other) => other.classList.toggle("is-selected", other === tab));
      renderProducts();
    });
  });


  input("comparison-search")?.addEventListener("input", () => {
    catalogPage = 1;
    renderProducts();
  });
  input("comparison-filter-category")?.addEventListener("change", (event) => {
    selectedCategory = event.currentTarget.value || "ALL";
    catalogPage = 1;
    renderProducts();
  });
  input("comparison-sort")?.addEventListener("change", (event) => {
    selectedSort = event.currentTarget.value || "UPDATED_DESC";
    catalogPage = 1;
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


  input("comparison-new-button")?.addEventListener("click", () => openComparisonPage("/new"));
  input("overview-new-comparison-btn")?.addEventListener("click", () => openComparisonPage("/new"));
  input("overview-view-comparisons-btn")?.addEventListener("click", () => openComparisonPage());
  input("comparison-back-to-list-btn")?.addEventListener("click", () => openComparisonPage());
  input("comparison-cancel-edit-button")?.addEventListener("click", () => openComparisonPage());
  input("comparison-reset-button")?.addEventListener("click", () => {
    const product = products.find((item) => item.id === input("comparison-id").value);
    if (product) editProduct(product);
    else resetForm();
  });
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
      ...(input("comparison-brand").value.trim() || input("comparison-model").value.trim() ? {brand:input("comparison-brand").value.trim(),model:input("comparison-model").value.trim(),variant:input("comparison-variant").value.trim()||undefined} : {}),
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
      openComparisonPage();
      showAdminToast(id ? "Comparison product updated." : "Comparison product saved.");
      await loadComparisonAdmin().catch(() => showAdminToast("Saved, but the catalog could not be refreshed.", true));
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
    const step = event.target.closest("[data-catalog-step]");
    if (step) {
      const direction = Number(step.dataset.catalogStep);
      catalogPage += direction;
      renderProducts();
      const next = listEl.querySelector(`[data-catalog-step="${direction}"]:not(:disabled)`)
        || listEl.querySelector("[data-catalog-step]:not(:disabled)");
      next?.focus({ preventScroll: true });
      return;
    }
    if (event.target.closest("[data-empty-add-product]")) {
      openComparisonPage("/new");
      return;
    }
    if (event.target.closest("[data-empty-clear-filters]")) {
      selectedStatus = "ALL";
      selectedCategory = "ALL";
      catalogPage = 1;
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
  window.addEventListener("hashchange", applyComparisonRoute);
  applyComparisonRoute();
})();
