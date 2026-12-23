(function (global) {
  "use strict";

  const isStaticServe =
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") &&
    window.location.port === "3000";
  const API = `${isStaticServe ? "http://localhost:8787" : ""}/api`;

  let tenantSlug = null;
  const host = window.location.hostname.toLowerCase();
  if (host.endsWith(".store254.co.ke")) {
    const sub = host.slice(0, -".store254.co.ke".length);
    if (sub && sub !== "www" && sub !== "api") tenantSlug = sub;
  } else if (host.endsWith(".localhost")) {
    const sub = host.slice(0, -".localhost".length);
    if (sub && sub !== "www" && sub !== "api") tenantSlug = sub;
  }
  const urlParams = new URLSearchParams(window.location.search);
  const queryStore = urlParams.get("store") || urlParams.get("subdomain");
  if (queryStore) tenantSlug = queryStore.toLowerCase().trim();

  const STATE = {
    tenant: null,
    user: null,
    token: null,
    hasSession: false,
    inquiries: [],
    inquiryFilter: "ALL",
    propertyFilter: "ALL",
    modalImages: [],
    modalAmenities: [],
    settingBannerUrl: "",
    settingLogoUrl: "",
  };

  const LAND_PRESET_AMENITIES = [
    "Water on Site",
    "Near Schools",
    "Near Hospitals",
    "Electricity / KPLC",
    "Graded Access Roads",
    "Beaconed",
    "Perimeter Fence",
    "Gated Community",
    "Ready Title Deed",
  ];

  const HOUSE_PRESET_AMENITIES = [
    "Ready Title Deed",
    "Borehole Water",
    "Council Water",
    "Near Schools",
    "Near Hospitals",
    "KPLC Token Meter",
    "Self-Contained DSQ",
    "Perimeter Wall & Electric Fence",
    "Cabro Paved",
    "Backup Generator",
    "Solar Water Heating",
    "Swimming Pool",
  ];

  global.allProducts = [];
  global.currentPage = "dashboard";

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatKes(n) {
    return `KES ${Number(n || 0).toLocaleString("en-KE")}`;
  }

  function buildWaHref(phone, text) {
    let digits = String(phone || "").replace(/\D/g, "");
    if (digits.startsWith("0") && digits.length === 10) digits = `254${digits.slice(1)}`;
    if (!digits) return "";
    const u = new URL(`https://wa.me/${digits}`);
    if (text) u.searchParams.set("text", text);
    return u.href;
  }

  function showToast(msg, isError = false) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = String(msg || "");
    el.className = `fixed bottom-5 right-5 z-50 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg ${
      isError ? "bg-red-600" : "bg-slate-900"
    }`;
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.add("hidden"), 3200);
  }
  global.showToast = showToast;

  function apiErrorMessage(res, fallback) {
    return res?.data?.error?.message || res?.data?.message || fallback;
  }
  global.apiErrorMessage = apiErrorMessage;

  async function apiFetch(path, opts = {}) {
    const isFormData = typeof FormData !== "undefined" && opts.body instanceof FormData;
    const headers = isFormData
      ? { ...(opts.headers || {}) }
      : { "Content-Type": "application/json", ...(opts.headers || {}) };
    if (tenantSlug) headers["X-Tenant-Slug"] = tenantSlug;
    if (STATE.token && path !== "/auth/login") {
      headers.Authorization = `Bearer ${STATE.token}`;
    }
    try {
      const r = await fetch(API + path, {
        cache: "no-store",
        ...opts,
        headers,
        credentials: "include",
      });
      const data = await r.json().catch(() => ({}));
      if (r.status === 401 && STATE.hasSession && path !== "/auth/login" && path !== "/auth/logout") {
        handleLogout("Your session expired. Sign in again.");
      }
      return { ok: r.ok, status: r.status, data };
    } catch {
      return { ok: false, status: 0, data: { message: "Network error" } };
    }
  }
  global.apiFetch = apiFetch;

  global.updateProductCountBadge = (count) => {
    const el = document.getElementById("products-count-badge");
    if (el) el.textContent = `${count} listing${count === 1 ? "" : "s"}`;
  };

  function toggleAdminSidebar(forceOpen) {
    const sidebar = document.getElementById("mobile-sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    if (!sidebar || !backdrop) return;
    const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : !sidebar.classList.contains("is-open");
    sidebar.classList.toggle("is-open", shouldOpen);
    backdrop.classList.toggle("is-visible", shouldOpen);
  }
  global.toggleAdminSidebar = toggleAdminSidebar;

  function classifyListing(item) {
    const reMeta = item?.metadata?.realEstate || {};
    const isLand =
      String(reMeta.category || "").toLowerCase() === "land" ||
      /plot|land|acre|50\s*x\s*100/i.test(`${item?.title || ""} ${item?.categoryName || ""}`);
    if (isLand) return "LAND_PLOTS";
    return "SALE_PROPERTIES";
  }

  const PAGE_META = {
    dashboard: ["Agency Overview", "Track houses, apartments, titled land plots, and buyer site visit requests"],
    products: ["Properties & Plots", "Publish houses, apartments, and titled plots for cash or installment purchase"],
    categories: ["Auto Categories", "Listings automatically sort into Houses, Apartments, Commercial & Titled Land"],
    orders: ["Site Visits & Leads", "Schedule guided viewings and follow up with buyers & investors"],
    settings: ["Agency Settings", "Customize hero headline, background image, mobile numbers, office & colour"],
  };

  function showPage(name) {
    const target = PAGE_META[name] ? name : "dashboard";
    global.currentPage = target;
    toggleAdminSidebar(false);
    ["dashboard", "products", "categories", "orders", "settings"].forEach((p) => {
      document.getElementById(`page-${p}`)?.classList.toggle("hidden", p !== target);
      document.getElementById(`nav-${p}`)?.classList.toggle("active", p === target);
      document.getElementById(`mobile-nav-${p}`)?.classList.toggle("active", p === target);
    });
    const [title, sub] = PAGE_META[target];
    const tEl = document.getElementById("page-title");
    const sEl = document.getElementById("page-subtitle");
    if (tEl) tEl.textContent = title;
    if (sEl) sEl.textContent = sub;

    if (target === "products") renderListings();
    if (target === "categories") renderAutoCategoriesPanel();
    if (target === "orders") renderInquiriesPage();
    if (target === "dashboard") refreshDashboard();
    if (target === "settings") populateSettingsForm();
  }
  global.showPage = showPage;

  function renderFocusBanner() {
    const banner = document.getElementById("re-admin-focus-banner");
    if (!banner) return;
    const cfg = STATE.tenant?.settings?.templateConfig || {};
    const propLabels = {
      houses: "Houses & Villas",
      apartments: "Apartments For Sale",
      land: "Land & Plots",
      commercial: "Commercial Properties",
      "off-plan": "Off-Plan Projects",
    };
    const txLabels = { sale: "Cash Sale", installment: "Installments" };
    const props = (cfg.propertyTypes || ["houses", "apartments", "land"]).map((p) => propLabels[p] || p);
    const txs = (cfg.transactionTypes || ["sale", "installment"])
      .filter((t) => t !== "rent")
      .map((t) => txLabels[t] || t);

    banner.innerHTML = `
      <div style="min-width:0">
        <div style="font-size:0.78rem;font-weight:800;color:#0f172a;margin-bottom:0.35rem">
          Real Estate Sales &amp; Land Focus (Storefront &amp; Auto-Categories Synced)
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:0.35rem">
          ${props.map((p) => `<span class="re-admin-chip">${esc(p)}</span>`).join("")}
          ${txs.map((t) => `<span class="re-admin-chip" style="border-style:dashed">${esc(t)}</span>`).join("")}
        </div>
      </div>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap">
        <button type="button" onclick="openCreator('sale')" class="btn-primary text-xs">+ Add House / Apartment</button>
        <button type="button" onclick="openCreator('land')" class="btn-secondary text-xs">+ Add Plot / Land</button>
        <button type="button" onclick="showPage('categories')" class="btn-secondary text-xs">Auto Categories</button>
      </div>
    `;
  }

  function renderInquiryRowHtml(inq) {
    const waHref = buildWaHref(
      inq.customerPhone,
      `Hi ${inq.customerName}, following up from ${STATE.tenant?.name || "our agency"} regarding ${inq.itemTitle || "your property inquiry"}.`
    );
    return `
      <div class="re-admin-lead-card mb-2.5">
        <div style="min-width:0;flex:1">
          <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap">
            <strong style="font-size:0.9rem;color:#0f172a">${esc(inq.customerName)}</strong>
            <span class="re-admin-pill is-sale">${esc(String(inq.inquiryType || "SITE_VISIT").replace(/_/g, " "))}</span>
            <span style="font-size:0.75rem;color:#64748b">${esc(inq.customerPhone)}</span>
          </div>
          <div style="font-size:0.78rem;color:#475569;margin-top:0.25rem">
            ${inq.itemTitle ? `<strong>Property:</strong> ${esc(inq.itemTitle)} · ` : ""}
            ${inq.preferredDate ? `<strong>Visit:</strong> ${esc(inq.preferredDate)} ${esc(inq.preferredTime || "")}` : ""}
            ${inq.guestsCount ? ` (${inq.guestsCount} guest${inq.guestsCount > 1 ? "s" : ""})` : ""}
            ${inq.pickupPoint ? ` · Pickup: ${esc(inq.pickupPoint)}` : ""}
            ${inq.preferredLocation ? `<strong>Looking in:</strong> ${esc(inq.preferredLocation)}` : ""}
            ${inq.budgetKes ? ` · <strong>Budget:</strong> ${formatKes(inq.budgetKes)}` : ""}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap">
          <a href="tel:${esc(inq.customerPhone)}" class="btn-secondary text-xs" style="padding:0.35rem 0.65rem">Call</a>
          ${waHref ? `<a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="btn-secondary text-xs" style="padding:0.35rem 0.65rem;color:#15803d;border-color:#bbf7d0">WhatsApp</a>` : ""}
          <select onchange="updateInquiryStatus(${JSON.stringify(inq.id)}, this.value)" class="input text-xs py-1 w-auto">
            ${["NEW", "CONTACTED", "SCHEDULED", "COMPLETED", "CLOSED"]
              .map((st) => `<option value="${st}" ${inq.status === st ? "selected" : ""}>${st}</option>`)
              .join("")}
          </select>
        </div>
      </div>
    `;
  }

  function renderInquiriesPage() {
    const pageOrders = document.getElementById("page-orders");
    if (!pageOrders) return;
    const counts = {
      ALL: STATE.inquiries.length,
      SITE_VISIT: STATE.inquiries.filter((i) => i.inquiryType === "SITE_VISIT").length,
      LEAD_REQUEST: STATE.inquiries.filter((i) => i.inquiryType === "LEAD_REQUEST").length,
      NEW: STATE.inquiries.filter((i) => i.status === "NEW").length,
      SCHEDULED: STATE.inquiries.filter((i) => i.status === "SCHEDULED").length,
      COMPLETED: STATE.inquiries.filter((i) => i.status === "COMPLETED").length,
    };
    const filtered = STATE.inquiries.filter((i) => {
      if (STATE.inquiryFilter === "ALL") return true;
      if (STATE.inquiryFilter === "SITE_VISIT" || STATE.inquiryFilter === "LEAD_REQUEST") {
        return i.inquiryType === STATE.inquiryFilter;
      }
      return i.status === STATE.inquiryFilter;
    });
    pageOrders.innerHTML = `
      <div class="flex gap-2 mb-5 flex-wrap">
        ${[
          ["ALL", `All (${counts.ALL})`],
          ["SITE_VISIT", `Site Visits (${counts.SITE_VISIT})`],
          ["LEAD_REQUEST", `Buyer Leads (${counts.LEAD_REQUEST})`],
          ["NEW", `New (${counts.NEW})`],
          ["SCHEDULED", `Scheduled (${counts.SCHEDULED})`],
          ["COMPLETED", `Completed (${counts.COMPLETED})`],
        ]
          .map(
            ([key, label]) =>
              `<button type="button" data-re-inq-filter="${key}" class="text-xs ${STATE.inquiryFilter === key ? "btn-primary" : "btn-secondary"}">${esc(label)}</button>`
          )
          .join("")}
      </div>
      <div>
        ${
          filtered.length
            ? filtered.map(renderInquiryRowHtml).join("")
            : '<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-400">No site visits or buyer leads match this filter.</div>'
        }
      </div>
    `;
    pageOrders.querySelectorAll("[data-re-inq-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        STATE.inquiryFilter = btn.dataset.reInqFilter;
        renderInquiriesPage();
      });
    });
  }

  global.updateInquiryStatus = async (id, status) => {
    const res = await apiFetch(`/store/inquiries/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const target = STATE.inquiries.find((i) => i.id === id);
      if (target) target.status = status;
      showToast("Lead / visit status updated!");
      await refreshDashboard();
    }
  };

  function renderListings() {
    const tableCard = document.getElementById("re-table-card");
    const tbody = document.getElementById("products-table-body");
    if (!tbody || !tableCard) return;

    tableCard.classList.remove("hidden");

    const q = (document.getElementById("product-search")?.value || "").trim().toLowerCase();
    let list = (global.allProducts || []).filter((p) => {
      if (q) {
        const hay = `${p.title || ""} ${p.attributes?.location || ""} ${p.categoryName || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (STATE.propertyFilter === "SALE_PROPERTIES") return classifyListing(p) === "SALE_PROPERTIES";
      if (STATE.propertyFilter === "LAND_PLOTS") return classifyListing(p) === "LAND_PLOTS";
      if (STATE.propertyFilter === "PUBLISHED") return p.status === "PUBLISHED";
      if (STATE.propertyFilter === "DRAFT") return p.status === "DRAFT";
      return true;
    });

    global.updateProductCountBadge(list.length);

    if (!list.length) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="px-5 py-10 text-center text-slate-400">No properties or plots match this view. Click "+ Add House / Apartment" or "+ Add Land / Plot" above.</td></tr>';
      return;
    }

    tbody.innerHTML = list
      .map((p) => {
        const reMeta = p.metadata?.realEstate || {};
        const attrs = p.attributes || {};
        const isLand = classifyListing(p) === "LAND_PLOTS";
        const txLabel = isLand ? "LAND / PLOT" : "FOR SALE";
        const txClass = isLand ? "is-land" : "is-sale";
        const marketStatus = String(reMeta.status || "available").toUpperCase();
        const marketClass =
          marketStatus === "SOLD" ? "is-sold" : marketStatus === "RESERVED" ? "is-reserved" : marketStatus === "FEATURED" ? "is-featured" : "is-sale";

        const specParts = [];
        if (attrs.location) specParts.push(attrs.location);
        if (attrs.bedrooms !== undefined && attrs.bedrooms !== "") {
          specParts.push(`${attrs.bedrooms} Bed`);
        }
        if (attrs.plot_size || attrs.plotSize) specParts.push(attrs.plot_size || attrs.plotSize);
        if (attrs.title_type || attrs.titleType) specParts.push(attrs.title_type || attrs.titleType);

        const priceText = formatKes(p.basePrice);
        const editClick = `openPropertyModal(${JSON.stringify(p.id)})`;

        return `
          <tr class="hover:bg-slate-50 transition-colors cursor-pointer" onclick="${esc(editClick)}">
            <td class="px-5 py-3">
              <div class="flex items-center gap-3">
                ${
                  p.images?.[0]
                    ? `<img src="${esc(p.images[0])}" class="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0" />`
                    : '<div class="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0"><i data-lucide="building-2" class="w-4 h-4"></i></div>'
                }
                <div class="min-w-0">
                  <p class="font-bold text-slate-900 text-sm">${esc(p.title)}</p>
                  <span class="re-admin-pill ${txClass}">${esc(txLabel)}</span>
                </div>
              </div>
            </td>
            <td class="px-5 py-3 text-xs text-slate-600">${esc(p.categoryName || reMeta.category || "Auto")}</td>
            <td class="px-5 py-3 text-sm font-bold text-slate-900">
              ${priceText}
              ${reMeta.installmentPlan?.depositPercent ? `<div class="text-[11px] font-semibold text-emerald-700">${reMeta.installmentPlan.depositPercent}% dep · ${reMeta.installmentPlan.months}m</div>` : ""}
            </td>
            <td class="px-5 py-3 text-xs text-slate-600">${esc(specParts.join(" · ") || "—")}</td>
            <td class="px-5 py-3">
              <span class="re-admin-pill ${marketClass}">${esc(marketStatus)}</span>
              <div class="text-[10px] text-slate-400 mt-0.5">${esc(p.status || "PUBLISHED")}</div>
            </td>
            <td class="px-5 py-3 text-right" onclick="event.stopPropagation()">
              <div class="inline-flex items-center gap-1.5">
                <button type="button" onclick="${esc(editClick)}" class="text-xs text-slate-600 hover:text-emerald-700 px-2 py-1 rounded-lg hover:bg-emerald-50">Edit</button>
                <button type="button" onclick="deleteProduct(${JSON.stringify(p.id)}, ${JSON.stringify(p.title)})" class="text-xs text-slate-500 hover:text-red-600 px-2 py-1 rounded-lg hover:bg-red-50">Delete</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    if (global.lucide?.createIcons) global.lucide.createIcons();
  }
  global.filterProducts = renderListings;

  async function loadProducts() {
    const res = await apiFetch("/items?limit=200&includeAll=true");
    global.allProducts = res.ok ? res.data?.data?.items || res.data?.data || [] : [];
    renderListings();
    await refreshDashboard();
  }
  global.loadProducts = loadProducts;

  global.deleteProduct = async (id, title) => {
    if (!confirm(`Delete "${title}"?`)) return;
    const res = await apiFetch(`/items/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      showToast("Listing deleted.");
      await loadProducts();
    } else {
      showToast(apiErrorMessage(res, "Could not delete listing."), true);
    }
  };

  function renderAutoCategoriesPanel() {
    const panel = document.getElementById("re-auto-categories-panel");
    if (!panel) return;
    const cfg = STATE.tenant?.settings?.templateConfig || {};
    const currentProps = new Set(cfg.propertyTypes || ["houses", "apartments", "land", "commercial"]);
    const currentTxs = new Set(cfg.transactionTypes || ["sale", "installment"]);

    const autoBuckets = [
      { title: "Houses & Villas For Sale", desc: "Maisonettes, Bungalows, Townhouses & Luxury Villas with Cash or Installment Pricing" },
      { title: "Apartments & Penthouses", desc: "1BR–4BR+ Apartments, Penthouses & Duplexes For Sale" },
      { title: "Land & Titled Plots", desc: "50x100 ft, 1/8 Acre & Acreage with Freehold/Leasehold Titles & Deposit Plans" },
      { title: "Commercial & Off-Plan Projects", desc: "Commercial Buildings & Ongoing Developer Milestone Projects" },
    ];

    panel.innerHTML = `
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 class="text-sm font-black text-slate-900">Automated Property Categories (Zero Manual Setup)</h3>
          <p class="text-xs text-slate-500 mt-0.5">Whenever you publish a House, Apartment, or Land Plot for sale, Store254 automatically sorts it into the right storefront section and search filters.</p>
        </div>
        <button type="button" onclick="syncAutoCategories()" class="btn-primary text-xs">Sync Focus &amp; Auto-Categories</button>
      </div>
      <div class="re-auto-cat-grid">
        ${autoBuckets
          .map(
            (b) => `
              <div class="re-auto-cat-card">
                <div class="text-xs font-black text-slate-900">${esc(b.title)}</div>
                <div class="text-[11px] text-slate-600 mt-1">${esc(b.desc)}</div>
              </div>
            `
          )
          .join("")}
      </div>
      <div class="mt-4 pt-3 border-t border-slate-200 flex flex-wrap gap-3 items-center text-xs">
        <span class="font-bold text-slate-700">Active Focus:</span>
        ${[
          ["houses", "Houses & Villas"],
          ["apartments", "Apartments For Sale"],
          ["land", "Land & Plots"],
          ["commercial", "Commercial"],
        ]
          .map(
            ([val, lbl]) => `
              <label class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 cursor-pointer">
                <input type="checkbox" name="re-auto-cat-prop" value="${val}" ${currentProps.has(val) ? "checked" : ""} />
                <span class="font-semibold text-slate-800">${esc(lbl)}</span>
              </label>
            `
          )
          .join("")}
        ${[
          ["sale", "Cash Sale"],
          ["installment", "Installments"],
        ]
          .map(
            ([val, lbl]) => `
              <label class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 cursor-pointer">
                <input type="checkbox" name="re-auto-cat-tx" value="${val}" ${currentTxs.has(val) ? "checked" : ""} />
                <span class="font-semibold text-slate-800">${esc(lbl)}</span>
              </label>
            `
          )
          .join("")}
      </div>
    `;
  }

  global.syncAutoCategories = async () => {
    const props = Array.from(document.querySelectorAll('input[name="re-auto-cat-prop"]:checked')).map((el) => el.value);
    const txs = Array.from(document.querySelectorAll('input[name="re-auto-cat-tx"]:checked')).map((el) => el.value);
    if (!props.length || !txs.length) {
      showToast("Select at least one property focus and transaction type.", true);
      return;
    }
    const existingCfg = STATE.tenant?.settings?.templateConfig || {};
    const res = await apiFetch("/store/settings/real-estate-tune", {
      method: "POST",
      body: JSON.stringify({
        propertyTypes: props,
        transactionTypes: txs,
        stats: existingCfg.stats || { yearsExperience: 5, propertiesSold: 40, happyClients: 85 },
      }),
    });
    if (res.ok) {
      if (STATE.tenant?.settings) {
        STATE.tenant.settings.templateConfig = { ...existingCfg, propertyTypes: props, transactionTypes: txs };
      }
      showToast("Focus & auto-categories synced!");
      renderFocusBanner();
    } else {
      showToast(apiErrorMessage(res, "Could not sync focus."), true);
    }
  };

  function syncPropertyModalCategoryFields() {
    const cat = document.getElementById("re-prop-category")?.value || "house";
    const isLand = cat === "land";
    document.getElementById("re-prop-building-specs")?.classList.toggle("hidden", isLand);
    document.getElementById("re-prop-land-specs")?.classList.toggle("hidden", !isLand);
    renderModalAmenities();
  }

  function renderModalAmenities() {
    const cat = document.getElementById("re-prop-category")?.value || "house";
    const presets = cat === "land" ? LAND_PRESET_AMENITIES : HOUSE_PRESET_AMENITIES;
    const presetEl = document.getElementById("re-prop-preset-amenities");
    const selectedEl = document.getElementById("re-prop-selected-amenities");
    const activeSet = new Set(STATE.modalAmenities);

    if (presetEl) {
      presetEl.innerHTML = presets
        .map((am) => {
          const on = activeSet.has(am);
          return `<button type="button" onclick="toggleModalAmenity(${JSON.stringify(am)})" class="text-[11px] font-bold px-2.5 py-1 rounded-full border ${
            on ? "bg-emerald-700 text-white border-emerald-700" : "bg-white text-slate-700 border-slate-200 hover:border-emerald-400"
          }">${on ? "✓ " : "+ "}${esc(am)}</button>`;
        })
        .join("");
    }

    if (selectedEl) {
      selectedEl.innerHTML = STATE.modalAmenities.length
        ? STATE.modalAmenities
            .map(
              (am, idx) =>
                `<span class="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">${esc(
                  am
                )} <button type="button" onclick="removeModalAmenity(${idx})" class="text-emerald-700 hover:text-red-600 font-black">×</button></span>`
            )
            .join("")
        : '<span class="text-[11px] text-slate-400">No amenities selected yet — tap presets above or add custom ones.</span>';
    }
  }

  global.toggleModalAmenity = (label) => {
    const idx = STATE.modalAmenities.indexOf(label);
    if (idx >= 0) STATE.modalAmenities.splice(idx, 1);
    else STATE.modalAmenities.push(label);
    renderModalAmenities();
  };

  global.removeModalAmenity = (idx) => {
    STATE.modalAmenities.splice(idx, 1);
    renderModalAmenities();
  };

  global.addCustomModalAmenity = () => {
    const inp = document.getElementById("re-prop-custom-amenity");
    const raw = (inp?.value || "").trim();
    if (!raw) return;
    if (!STATE.modalAmenities.includes(raw)) {
      STATE.modalAmenities.push(raw);
    }
    if (inp) inp.value = "";
    renderModalAmenities();
  };

  function renderModalPhotos() {
    const strip = document.getElementById("re-prop-photo-strip");
    if (!strip) return;
    strip.innerHTML = STATE.modalImages
      .map(
        (url, idx) => `
          <div class="rental-photo-thumb">
            <img src="${esc(url)}" alt="Photo ${idx + 1}" />
            <button type="button" class="rental-photo-remove" onclick="removePropertyModalPhoto(${idx})">×</button>
          </div>
        `
      )
      .join("");
  }
  global.removePropertyModalPhoto = (idx) => {
    STATE.modalImages.splice(idx, 1);
    renderModalPhotos();
  };

  function openPropertyModal(itemId = null, presetCategory = "house") {
    const modal = document.getElementById("re-property-modal");
    const form = document.getElementById("re-property-form");
    const errEl = document.getElementById("re-prop-error");
    if (!modal || !form) return;
    errEl?.classList.add("hidden");
    form.reset();

    const item = itemId ? (global.allProducts || []).find((p) => p.id === itemId) : null;
    document.getElementById("re-prop-id").value = item ? item.id : "";
    document.getElementById("re-prop-modal-title").textContent = item
      ? classifyListing(item) === "LAND_PLOTS"
        ? "Edit Land / Plot"
        : "Edit House / Apartment"
      : presetCategory === "land"
        ? "Add Land / Plot"
        : "Add House / Apartment";

    if (item) {
      const reMeta = item.metadata?.realEstate || {};
      const attrs = item.attributes || {};
      const inferredCat =
        reMeta.category || (classifyListing(item) === "LAND_PLOTS" ? "land" : "house");
      document.getElementById("re-prop-category").value = inferredCat;
      document.getElementById("re-prop-status").value = reMeta.status || "available";
      document.getElementById("re-prop-publish").value = item.status || "PUBLISHED";
      document.getElementById("re-prop-title").value = item.title || "";
      document.getElementById("re-prop-price").value = String(item.basePrice || "");
      document.getElementById("re-prop-location").value = attrs.location || "";
      document.getElementById("re-prop-landmark").value = reMeta.landmarkDistance || "";
      document.getElementById("re-prop-house-type").value = attrs.house_type || attrs.houseType || "";
      document.getElementById("re-prop-bedrooms").value = attrs.bedrooms != null ? String(attrs.bedrooms) : "";
      document.getElementById("re-prop-bathrooms").value = attrs.bathrooms != null ? String(attrs.bathrooms) : "";
      document.getElementById("re-prop-area-sqm").value = attrs.area_sqm != null ? String(attrs.area_sqm) : "";
      document.getElementById("re-prop-parking").value = attrs.parking != null ? String(attrs.parking) : "";
      document.getElementById("re-prop-compound-size").value = attrs.compound_size || "";
      document.getElementById("re-prop-plot-size").value = attrs.plot_dimension || attrs.plot_size || attrs.plotSize || attrs.acres || attrs.acreage || "";
      const existingPlan = reMeta.installmentPlan || {};
      const existingDepAmt =
        existingPlan.depositAmount != null
          ? Number(existingPlan.depositAmount)
          : existingPlan.depositPercent != null && Number(item.basePrice) > 0
            ? Math.round((Number(item.basePrice) * Number(existingPlan.depositPercent)) / 100)
            : null;
      document.getElementById("re-prop-dep-amount").value = existingDepAmt != null && existingDepAmt > 0 ? String(existingDepAmt) : "";
      document.getElementById("re-prop-months").value = existingPlan.months != null ? String(existingPlan.months) : "";
      document.getElementById("re-prop-video").value = reMeta.videoUrl || "";
      document.getElementById("re-prop-description").value = item.description || "";
      const existingAm = Array.isArray(reMeta.amenities)
        ? reMeta.amenities
        : Array.isArray(attrs.amenities)
          ? attrs.amenities
          : [];
      STATE.modalAmenities = existingAm.slice();
      STATE.modalImages = Array.isArray(item.images) ? item.images.slice(0, 5) : [];
    } else {
      document.getElementById("re-prop-category").value = presetCategory;
      STATE.modalAmenities = presetCategory === "land" ? ["Water on Site", "Ready Title Deed"] : ["Borehole Water", "KPLC Token Meter"];
      STATE.modalImages = [];
    }

    syncPropertyModalCategoryFields();
    renderModalPhotos();
    document.getElementById("re-prop-upload-status").textContent = `${STATE.modalImages.length}/5 photo(s) attached.`;
    modal.classList.remove("hidden");
  }
  global.openPropertyModal = openPropertyModal;

  function closePropertyModal() {
    document.getElementById("re-property-modal")?.classList.add("hidden");
  }
  global.closePropertyModal = closePropertyModal;

  global.openCreator = (mode) => {
    openPropertyModal(null, mode === "land" ? "land" : "house");
  };

  async function optimizeUploadFile(rawFile, preset) {
    if (!global.StoreMediaOptimizer?.optimizeImageFileForUpload) return rawFile;
    try {
      const result = await global.StoreMediaOptimizer.optimizeImageFileForUpload(rawFile, preset);
      const candidate = result && result.file ? result.file : result;
      return candidate instanceof Blob ? candidate : rawFile;
    } catch {
      return rawFile;
    }
  }

  async function handlePropertyPhotoUpload(ev) {
    const files = Array.from(ev.target?.files || []);
    ev.target.value = "";
    if (!files.length) return;
    const statusEl = document.getElementById("re-prop-upload-status");
    const batch = files.slice(0, Math.max(0, 5 - STATE.modalImages.length));
    if (statusEl) statusEl.textContent = "Uploading optimized photos...";
    let failedCount = 0;
    for (const rawFile of batch) {
      const uploadFile = await optimizeUploadFile(rawFile, "product");
      const fd = new FormData();
      fd.append("file", uploadFile);
      const res = await apiFetch("/store/settings/media", { method: "POST", body: fd });
      const url = res?.data?.data?.url || res?.data?.url;
      if (res.ok && url) {
        STATE.modalImages.push(url);
      } else {
        failedCount += 1;
        showToast(apiErrorMessage(res, "Photo upload failed."), true);
      }
    }
    if (statusEl) {
      statusEl.textContent = failedCount
        ? `${STATE.modalImages.length}/5 photo(s) ready (${failedCount} failed).`
        : `${STATE.modalImages.length}/5 photo(s) ready.`;
    }
    renderModalPhotos();
  }

  async function refreshDashboard() {
    const inqRes = await apiFetch("/store/inquiries");
    STATE.inquiries = inqRes.ok && Array.isArray(inqRes.data?.data) ? inqRes.data.data : [];

    const all = global.allProducts || [];
    const activeCount = all.filter((p) => p.status === "PUBLISHED").length;
    const pendingInq = STATE.inquiries.filter((i) => i.status === "NEW" || i.status === "SCHEDULED").length;
    const saleCount = all.filter((p) => classifyListing(p) === "SALE_PROPERTIES").length;
    const landCount = all.filter((p) => classifyListing(p) === "LAND_PLOTS").length;

    const setStat = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };
    setStat("stat-products", activeCount);
    setStat("stat-orders", STATE.inquiries.length);
    setStat("stat-pending", pendingInq);
    setStat("stat-revenue", `${saleCount} Homes · ${landCount} Plots`);

    const badge = document.getElementById("sidebar-pending-badge");
    if (badge) {
      badge.textContent = String(pendingInq);
      badge.classList.toggle("hidden", pendingInq <= 0);
    }

    renderFocusBanner();
    const recentBody = document.getElementById("dashboard-recent-orders");
    if (recentBody) {
      recentBody.innerHTML = STATE.inquiries.length
        ? STATE.inquiries.slice(0, 6).map(renderInquiryRowHtml).join("")
        : '<div class="text-center py-6 text-xs text-slate-400">No site visit bookings or buyer leads yet.</div>';
    }
    if (global.currentPage === "orders") renderInquiriesPage();
  }
  global.Store254RealEstateAdmin = { refreshDashboard };

  async function bootApp(user) {
    STATE.user = user;
    STATE.hasSession = true;
    document.getElementById("login-screen")?.classList.add("hidden");
    document.getElementById("app-shell")?.classList.remove("hidden");

    const nameEl = document.getElementById("sidebar-user-name");
    const roleEl = document.getElementById("sidebar-user-role");
    if (nameEl) nameEl.textContent = user.fullName || user.email || "Owner";
    if (roleEl) roleEl.textContent = user.role || "OWNER";

    const storeRes = await apiFetch("/store");
    if (storeRes.ok && storeRes.data?.data) {
      STATE.tenant = storeRes.data.data;
      const sName = document.getElementById("sidebar-store-name");
      if (sName) sName.textContent = STATE.tenant.name || "Real Estate Agency";
      document.documentElement.style.setProperty(
        "--re-admin-primary",
        STATE.tenant.settings?.primaryColor || "#16805a"
      );
      populateSettingsForm();
    }

    await loadProducts();
    renderAutoCategoriesPanel();
    if (global.lucide?.createIcons) global.lucide.createIcons();
  }

  function renderSettingMediaPreviews() {
    const bPrev = document.getElementById("re-set-banner-preview");
    const lPrev = document.getElementById("re-set-logo-preview");
    if (bPrev) {
      bPrev.innerHTML = STATE.settingBannerUrl
        ? `<img src="${esc(STATE.settingBannerUrl)}" alt="Hero Background" class="w-full h-full object-cover" />`
        : "No background uploaded";
    }
    if (lPrev) {
      lPrev.innerHTML = STATE.settingLogoUrl
        ? `<img src="${esc(STATE.settingLogoUrl)}" alt="Agency Logo" class="h-full object-contain p-2" />`
        : "No logo uploaded";
    }
  }

  function populateSettingsForm() {
    if (!STATE.tenant) return;
    const s = STATE.tenant.settings || {};
    const setV = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = v ?? "";
    };
    const stats = s.templateConfig?.agencyStats || {};
    setV("re-hero-tagline-input", s.tagline || "");
    setV("re-hero-desc-input", s.description || "");
    setV("re-set-name", STATE.tenant.name || "");
    setV("re-set-color", s.primaryColor || "#16805a");
    setV("re-set-phone", s.contactPhone || "");
    setV("re-set-whatsapp", s.socialLinks?.whatsapp || "");
    setV("re-set-email", s.contactEmail || "");
    setV("re-set-address", s.physicalAddress || "");
    setV("re-set-happy-clients", stats.happyClients ?? 350);
    setV("re-set-properties-sold", stats.propertiesSold ?? 120);
    setV("re-set-years-exp", stats.yearsExperience ?? 5);
    STATE.settingBannerUrl = s.bannerUrl || "";
    STATE.settingLogoUrl = s.logoUrl || "";
    renderSettingMediaPreviews();
  }

  global.clearSettingMedia = (kind) => {
    if (kind === "banner") STATE.settingBannerUrl = "";
    if (kind === "logo") STATE.settingLogoUrl = "";
    renderSettingMediaPreviews();
  };

  async function uploadSettingMedia(ev, kind) {
    const file = ev.target?.files?.[0];
    ev.target.value = "";
    if (!file) return;
    const uploadFile = await optimizeUploadFile(file, kind === "banner" ? "banner" : "logo");
    const fd = new FormData();
    fd.append("file", uploadFile);
    const res = await apiFetch("/store/settings/media", { method: "POST", body: fd });
    const url = res?.data?.data?.url || res?.data?.url;
    if (res.ok && url) {
      if (kind === "banner") STATE.settingBannerUrl = url;
      if (kind === "logo") STATE.settingLogoUrl = url;
      renderSettingMediaPreviews();
      showToast(`${kind === "banner" ? "Hero background" : "Logo"} uploaded! Click Save Settings to apply.`);
    } else {
      showToast(apiErrorMessage(res, "Upload failed."), true);
    }
  }

  document.getElementById("re-set-banner-upload")?.addEventListener("change", (ev) => uploadSettingMedia(ev, "banner"));
  document.getElementById("re-set-logo-upload")?.addEventListener("change", (ev) => uploadSettingMedia(ev, "logo"));

  document.getElementById("re-settings-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btnTop = document.getElementById("re-save-settings-btn");
    const btnBot = document.getElementById("re-save-settings-btn-bottom");
    [btnTop, btnBot].forEach((b) => {
      if (b) {
        b.disabled = true;
        b.textContent = "Saving...";
      }
    });

    const name = (document.getElementById("re-set-name")?.value || "").trim();
    const whatsapp = (document.getElementById("re-set-whatsapp")?.value || "").trim();
    const existingCfg = STATE.tenant?.settings?.templateConfig || {};
    const safePropTypes =
      Array.isArray(existingCfg.propertyTypes) && existingCfg.propertyTypes.length
        ? existingCfg.propertyTypes
        : ["houses", "apartments", "land"];
    const safeTxTypes = Array.isArray(existingCfg.transactionTypes)
      ? existingCfg.transactionTypes.filter((t) => t === "sale" || t === "installment")
      : [];
    const readInt = (id, fallback, max) => {
      const n = parseInt(document.getElementById(id)?.value ?? "", 10);
      return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : fallback;
    };
    const payload = {
      ...(name.length >= 2 ? { name } : {}),
      settings: {
        tagline: (document.getElementById("re-hero-tagline-input")?.value || "").trim(),
        description: (document.getElementById("re-hero-desc-input")?.value || "").trim(),
        bannerUrl: STATE.settingBannerUrl || "",
        logoUrl: STATE.settingLogoUrl || "",
        primaryColor: document.getElementById("re-set-color")?.value || "#16805a",
        contactPhone: (document.getElementById("re-set-phone")?.value || "").trim(),
        contactEmail: (document.getElementById("re-set-email")?.value || "").trim(),
        physicalAddress: (document.getElementById("re-set-address")?.value || "").trim(),
        socialLinks: {
          whatsapp,
        },
        templateConfig: {
          ...existingCfg,
          propertyTypes: safePropTypes,
          transactionTypes: safeTxTypes.length ? safeTxTypes : ["sale", "installment"],
          agencyStats: {
            happyClients: readInt("re-set-happy-clients", 350, 100000),
            propertiesSold: readInt("re-set-properties-sold", 120, 100000),
            yearsExperience: readInt("re-set-years-exp", 5, 150),
          },
        },
      },
    };

    const res = await apiFetch("/store/settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });

    [btnTop, btnBot].forEach((b) => {
      if (b) {
        b.disabled = false;
        b.textContent = "Save Settings";
      }
    });

    if (res.ok) {
      STATE.tenant = res.data?.data || STATE.tenant;
      const sName = document.getElementById("sidebar-store-name");
      if (sName && STATE.tenant?.name) sName.textContent = STATE.tenant.name;
      document.documentElement.style.setProperty(
        "--re-admin-primary",
        STATE.tenant?.settings?.primaryColor || "#16805a"
      );
      showToast("Settings saved & published to your website!");
    } else {
      showToast(apiErrorMessage(res, "Failed to save settings."), true);
    }
  });

  async function handleLogout(msg = "") {
    STATE.token = null;
    STATE.user = null;
    STATE.hasSession = false;
    await apiFetch("/auth/logout", { method: "POST" }).catch(() => {});
    document.getElementById("app-shell")?.classList.add("hidden");
    document.getElementById("login-screen")?.classList.remove("hidden");
    const errEl = document.getElementById("login-error");
    if (errEl && msg) {
      errEl.textContent = msg;
      errEl.classList.remove("hidden");
    }
  }
  global.handleLogout = handleLogout;

  document.getElementById("re-prop-category")?.addEventListener("change", syncPropertyModalCategoryFields);
  document.getElementById("re-prop-photo-upload")?.addEventListener("change", handlePropertyPhotoUpload);
  document.getElementById("re-prop-custom-amenity")?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      global.addCustomModalAmenity();
    }
  });

  document.getElementById("re-property-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("re-prop-error");
    const saveBtn = document.getElementById("re-prop-save-btn");
    errEl?.classList.add("hidden");

    const id = document.getElementById("re-prop-id")?.value || "";
    const rawCat = document.getElementById("re-prop-category")?.value || "house";
    const status = document.getElementById("re-prop-status")?.value || "available";
    const publishStatus = document.getElementById("re-prop-publish")?.value || "PUBLISHED";
    const title = (document.getElementById("re-prop-title")?.value || "").trim();
    const houseTypeInput = (document.getElementById("re-prop-house-type")?.value || "").trim();
    const category =
      rawCat === "land"
        ? "land"
        : /apartment|penthouse|duplex|flat|studio|bedsitter/i.test(`${houseTypeInput} ${title}`)
          ? "apartment"
          : "house";
    const basePrice = parseInt(document.getElementById("re-prop-price")?.value || "0", 10);
    const location = (document.getElementById("re-prop-location")?.value || "").trim();
    const landmarkDistance = (document.getElementById("re-prop-landmark")?.value || "").trim();

    if (!title || !location || !Number.isFinite(basePrice) || basePrice < 1) {
      if (errEl) {
        errEl.textContent = "Title, Location, and Asking Price are required.";
        errEl.classList.remove("hidden");
      }
      return;
    }

    const attributes = { location };
    if (STATE.modalAmenities.length) {
      attributes.amenities = STATE.modalAmenities.slice();
    }
    if (category === "land") {
      const landSize = (document.getElementById("re-prop-plot-size")?.value || "").trim();
      if (landSize) {
        attributes.plot_size = landSize;
        attributes.plot_dimension = landSize;
        if (/acre/i.test(landSize)) {
          attributes.acres = landSize;
        }
      }
    } else {
      const houseType = (document.getElementById("re-prop-house-type")?.value || "").trim();
      const beds = parseInt(document.getElementById("re-prop-bedrooms")?.value || "", 10);
      const baths = parseInt(document.getElementById("re-prop-bathrooms")?.value || "", 10);
      const sqm = parseInt(document.getElementById("re-prop-area-sqm")?.value || "", 10);
      const parking = parseInt(document.getElementById("re-prop-parking")?.value || "", 10);
      const compoundSize = (document.getElementById("re-prop-compound-size")?.value || "").trim();
      if (houseType) attributes.house_type = houseType;
      if (Number.isFinite(beds)) attributes.bedrooms = beds;
      if (Number.isFinite(baths)) attributes.bathrooms = baths;
      if (Number.isFinite(sqm)) attributes.area_sqm = sqm;
      if (Number.isFinite(parking)) attributes.parking = parking;
      if (compoundSize) attributes.plot_size = compoundSize;
    }

    const depAmount = parseInt(document.getElementById("re-prop-dep-amount")?.value || "", 10);
    const months = parseInt(document.getElementById("re-prop-months")?.value || "", 10);
    const videoUrl = (document.getElementById("re-prop-video")?.value || "").trim();
    const installmentPlan = {};
    if (Number.isFinite(depAmount) && depAmount > 0) installmentPlan.depositAmount = depAmount;
    if (Number.isFinite(months) && months > 0) installmentPlan.months = months;

    const payload = {
      title,
      description: (document.getElementById("re-prop-description")?.value || "").trim() || undefined,
      basePrice,
      stockQuantity: 1,
      trackInventory: false,
      itemType: "PHYSICAL",
      status: publishStatus,
      categoryId: null, // Backend auto-resolves category
      images: STATE.modalImages.slice(0, 5),
      attributes,
      metadata: {
        realEstate: {
          transactionType: "sale",
          category,
          status,
          ...(STATE.modalAmenities.length ? { amenities: STATE.modalAmenities.slice() } : {}),
          ...(landmarkDistance ? { landmarkDistance } : {}),
          ...(videoUrl ? { videoUrl } : {}),
          ...(Object.keys(installmentPlan).length ? { installmentPlan } : {}),
        },
      },
    };

    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";
    const res = id
      ? await apiFetch(`/items/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(payload) })
      : await apiFetch("/items", { method: "POST", body: JSON.stringify(payload) });
    saveBtn.disabled = false;
    saveBtn.textContent = "Save Listing";

    if (!res.ok) {
      if (errEl) {
        errEl.textContent = apiErrorMessage(res, "Failed to save property listing.");
        errEl.classList.remove("hidden");
      }
      return;
    }

    closePropertyModal();
    showToast(id ? "Listing updated!" : "Listing published & auto-categorized!");
    await loadProducts();
  });

  document.querySelectorAll("[data-re-prop-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      STATE.propertyFilter = btn.dataset.rePropFilter;
      document.querySelectorAll("[data-re-prop-filter]").forEach((b) => {
        b.className = `text-xs ${b.dataset.rePropFilter === STATE.propertyFilter ? "btn-primary" : "btn-secondary"}`;
      });
      renderListings();
    });
  });

  document.getElementById("re-login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("login-error");
    const btn = document.getElementById("login-btn");
    errEl?.classList.add("hidden");
    btn.disabled = true;
    const res = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: document.getElementById("login-email").value.trim(),
        password: document.getElementById("login-password").value,
      }),
    });
    btn.disabled = false;
    const d = res.data?.data;
    if (!res.ok || !d?.user || !d?.accessToken) {
      if (errEl) {
        errEl.textContent = apiErrorMessage(res, "Invalid email or password.");
        errEl.classList.remove("hidden");
      }
      return;
    }
    if (!["OWNER", "ADMIN", "STAFF"].includes(d.user.role)) {
      if (errEl) {
        errEl.textContent = "This account does not have agency admin access.";
        errEl.classList.remove("hidden");
      }
      return;
    }
    STATE.token = d.accessToken;
    await bootApp(d.user);
  });

  window.addEventListener("DOMContentLoaded", async () => {
    if (queryStore) {
      document.querySelectorAll('a[href="/"]').forEach((link) => {
        link.setAttribute("href", `/?store=${encodeURIComponent(queryStore.toLowerCase().trim())}`);
      });
    }
    if (tenantSlug) {
      const label = document.getElementById("login-store-name");
      if (label) label.textContent = `Sign in to manage ${tenantSlug}.store254.co.ke`;
    }
    const meRes = await apiFetch("/auth/me");
    const user = meRes.data?.data;
    if (meRes.ok && ["OWNER", "ADMIN", "STAFF"].includes(user?.role)) {
      await bootApp(user);
    }
    if (global.lucide?.createIcons) global.lucide.createIcons();
  });
})(typeof window !== "undefined" ? window : globalThis);
