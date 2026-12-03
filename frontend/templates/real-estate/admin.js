(function (global) {
  "use strict";

  const STATE = {
    initialized: false,
    inquiries: [],
    inquiryFilter: "ALL",
    propertyFilter: "ALL",
    tenant: null,
  };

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

  const PAGE_TEXT = {
    dashboard: {
      title: "Agency Overview",
      subtitle: "Track active properties, site visits, and buyer inquiries",
    },
    products: {
      title: "Properties & Plots",
      subtitle: "Manage homes, apartments, commercial spaces, and titled land",
    },
    categories: {
      title: "Property Types & Filters",
      subtitle: "Organise categories and search filters shown on your real estate site",
    },
    orders: {
      title: "Site Visits & Buyer Leads",
      subtitle: "Schedule viewings and follow up with buyers and tenants",
    },
    settings: {
      title: "Agency Settings & Setup",
      subtitle: "Update agency branding, colour, and real estate focus",
    },
    payments: {
      title: "M-Pesa & Booking Fees",
      subtitle: "Configure optional M-Pesa STK Push for deposits and booking fees",
    },
  };

  function applyWorkspaceBranding(tenant) {
    STATE.tenant = tenant || STATE.tenant;
    const primary = tenant?.settings?.primaryColor || "#16805a";
    document.documentElement.style.setProperty("--re-admin-primary", primary);

    // Update sidebar & mobile labels from retail to Real Estate
    const navReplacements = [
      ["#nav-dashboard", "layout-dashboard", "Agency Overview"],
      ["#nav-products", "building-2", "Properties & Plots"],
      ["#nav-categories", "sliders-horizontal", "Property Types & Filters"],
    ];
    for (const [sel, icon, label] of navReplacements) {
      const el = document.querySelector(sel);
      if (el) el.innerHTML = `<i data-lucide="${icon}" class="w-4 h-4"></i> ${esc(label)}`;
    }
    const navOrders = document.getElementById("nav-orders");
    if (navOrders) {
      const badge = document.getElementById("sidebar-pending-badge");
      const badgeHtml = badge ? badge.outerHTML : '<span id="sidebar-pending-badge" class="hidden ml-auto bg-amber-500 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full"></span>';
      navOrders.innerHTML = `<i data-lucide="calendar-check" class="w-4 h-4"></i> Site Visits &amp; Leads ${badgeHtml}`;
    }

    const navSettings = document.getElementById("nav-settings");
    if (navSettings) navSettings.innerHTML = '<i data-lucide="settings" class="w-4 h-4"></i> Agency Settings';

    // Mobile bottom bar labels
    const mobProd = document.querySelector("#mobile-nav-products span");
    if (mobProd) mobProd.textContent = "Properties";
    const mobOrd = document.querySelector("#mobile-nav-orders span:first-of-type");
    if (mobOrd) mobOrd.textContent = "Visits/Leads";
    const mobCat = document.querySelector("#mobile-nav-categories span");
    if (mobCat) mobCat.textContent = "Types";
    const mobQuickAdd = document.querySelector("#mobile-quick-products span");
    if (mobQuickAdd) mobQuickAdd.textContent = "Add Listing";
    const mobQuickOrd = document.querySelector("#mobile-quick-orders span");
    if (mobQuickOrd) mobQuickOrd.textContent = "Site Visits";

    const mobWelcomeDesc = document.querySelector(".mobile-hero-card p.text-\\[11px\\]");
    if (mobWelcomeDesc) {
      mobWelcomeDesc.textContent = "Manage properties & plots, confirm site visits, and convert buyer leads.";
    }

    // Update topbar "Add Product" -> "Add Property / Plot"
    const headerAdd = document.getElementById("header-add-product");
    if (headerAdd && (!global.currentPage || global.currentPage === "dashboard" || global.currentPage === "products")) {
      headerAdd.innerHTML = '<i data-lucide="plus" class="w-4 h-4"></i><span>Add Property / Plot</span>';
    }

    // Update Products page toolbar & table headings
    const prodSearch = document.getElementById("product-search");
    if (prodSearch) prodSearch.placeholder = "Search properties by title, estate, town, or plot size...";

    const filterChips = document.getElementById("product-filter-chips");
    if (filterChips) {
      filterChips.innerHTML = `
        <button type="button" data-re-prop-filter="ALL" class="btn-primary text-xs">All Listings</button>
        <button type="button" data-re-prop-filter="SALE" class="btn-secondary text-xs">For Sale</button>
        <button type="button" data-re-prop-filter="RENT" class="btn-secondary text-xs">For Rent / Lease</button>
        <button type="button" data-re-prop-filter="LAND" class="btn-secondary text-xs">Land &amp; Plots</button>
        <button type="button" data-re-prop-filter="PUBLISHED" class="btn-secondary text-xs">Published</button>
        <button type="button" data-re-prop-filter="DRAFT" class="btn-secondary text-xs">Drafts</button>
      `;
      filterChips.querySelectorAll("[data-re-prop-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          STATE.propertyFilter = btn.dataset.rePropFilter;
          filterChips.querySelectorAll("[data-re-prop-filter]").forEach((b) => {
            b.className = `text-xs ${b.dataset.rePropFilter === STATE.propertyFilter ? "btn-primary" : "btn-secondary"}`;
          });
          if (typeof global.filterProducts === "function") global.filterProducts();
        });
      });
    }

    const prodThead = document.querySelector("#page-products table thead tr");
    if (prodThead) {
      prodThead.innerHTML = `
        <th class="px-5 py-3 text-left">Property / Plot</th>
        <th class="px-5 py-3 text-left">Category</th>
        <th class="px-5 py-3 text-left">Price</th>
        <th class="px-5 py-3 text-left">Specs &amp; Location</th>
        <th class="px-5 py-3 text-left">Status</th>
        <th class="px-5 py-3 text-right">Actions</th>
      `;
    }

    const catSubtitle = document.querySelector(".admin-categories-subtitle");
    if (catSubtitle) {
      catSubtitle.textContent = "Organise property types (Houses, Apartments, Land, Commercial) and search filters";
    }
    const addFilterBtn = document.querySelector(".admin-categories-add-filter-btn span");
    if (addFilterBtn) addFilterBtn.textContent = "Add Property Filter";

    // Update Dashboard metric card labels
    const statLabels = document.querySelectorAll("#dashboard-metrics .stat-card p.uppercase");
    if (statLabels.length >= 4) {
      statLabels[0].textContent = "Active Listings";
      statLabels[1].textContent = "Site Visits & Leads";
      statLabels[2].textContent = "Pending Follow-up";
      statLabels[3].textContent = "For Sale / Rent";
    }
  }

  function renderAgencyFocusBanner() {
    const dash = document.getElementById("page-dashboard");
    if (!dash) return;
    let banner = document.getElementById("re-admin-focus-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "re-admin-focus-banner";
      banner.className = "re-admin-focus-banner";
      const metrics = document.getElementById("dashboard-metrics");
      if (metrics) dash.insertBefore(banner, metrics);
      else dash.prepend(banner);
    }

    const cfg = STATE.tenant?.settings?.templateConfig || {};
    const propLabels = {
      houses: "Houses & Villas",
      apartments: "Apartments & Bedsitters",
      land: "Land & Plots",
      commercial: "Commercial",
      "off-plan": "Off-Plan",
    };
    const txLabels = {
      sale: "For Sale",
      rent: "For Rent",
      installment: "Installment Plans",
    };
    const props = (cfg.propertyTypes || ["houses", "apartments", "land"]).map((p) => propLabels[p] || p);
    const txs = (cfg.transactionTypes || ["sale", "rent", "installment"]).map((t) => txLabels[t] || t);

    banner.innerHTML = `
      <div style="min-width:0">
        <div style="font-size:0.78rem;font-weight:800;color:#0f172a;margin-bottom:0.35rem">
          Real Estate Agency Focus (Backend &amp; Storefront Synced)
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:0.35rem">
          ${props.map((p) => `<span class="re-admin-chip">${esc(p)}</span>`).join("")}
          ${txs.map((t) => `<span class="re-admin-chip" style="border-style:dashed">${esc(t)}</span>`).join("")}
        </div>
      </div>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap">
        <button type="button" onclick="showPage('settings')" class="btn-secondary text-xs">Adjust Focus &amp; Colour</button>
        <button type="button" onclick="showPage('products'); setTimeout(openAddProductModal, 80)" class="btn-primary text-xs">+ Add Property</button>
      </div>
    `;
  }

  function renderDashboardInquiriesPanel() {
    const panel = document.getElementById("dashboard-recent-orders-panel");
    if (!panel) return;
    const heading = panel.querySelector("h3");
    if (heading) heading.textContent = "Recent Site Visits & Buyer Leads";
    const viewAllBtn = panel.querySelector("button");
    if (viewAllBtn) {
      viewAllBtn.textContent = "Manage all →";
      viewAllBtn.setAttribute("onclick", "showPage('orders')");
    }

    const body = document.getElementById("dashboard-recent-orders");
    if (!body) return;
    if (!STATE.inquiries.length) {
      body.innerHTML = `
        <div class="text-center py-6 space-y-2">
          <p class="text-sm font-semibold text-slate-500">No site visit bookings or buyer leads yet.</p>
          <p class="text-xs text-slate-400">Requests submitted on your real estate website appear here instantly.</p>
        </div>
      `;
      return;
    }

    body.innerHTML = STATE.inquiries
      .slice(0, 6)
      .map((inq) => renderInquiryRowHtml(inq))
      .join("");
    if (global.lucide?.createIcons) global.lucide.createIcons();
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
            ${inq.propertyType ? ` · ${esc(inq.propertyType)}` : ""}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap">
          <a href="tel:${esc(inq.customerPhone)}" class="btn-secondary text-xs" style="padding:0.35rem 0.65rem">Call</a>
          ${waHref ? `<a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="btn-secondary text-xs" style="padding:0.35rem 0.65rem;color:#15803d;border-color:#bbf7d0">WhatsApp</a>` : ""}
          <select onchange="window.Store254RealEstateAdmin.updateInquiryStatus(${JSON.stringify(inq.id)}, this.value)" class="input text-xs py-1 w-auto">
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
            ? filtered.map((inq) => renderInquiryRowHtml(inq)).join("")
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

  function renderPropertiesTableOverride(products) {
    const tbody = document.getElementById("products-table-body");
    if (!tbody) return false;

    let list = Array.isArray(products) ? products.slice() : [];
    if (STATE.propertyFilter === "SALE") {
      list = list.filter((p) => (p.metadata?.realEstate?.transactionType || "sale") === "sale");
    } else if (STATE.propertyFilter === "RENT") {
      list = list.filter((p) => ["rent", "lease"].includes(p.metadata?.realEstate?.transactionType || ""));
    } else if (STATE.propertyFilter === "LAND") {
      list = list.filter((p) => (p.metadata?.realEstate?.category || "").toLowerCase() === "land" || /plot|land|acre/i.test(`${p.title} ${p.categoryName || ""}`));
    } else if (STATE.propertyFilter === "PUBLISHED") {
      list = list.filter((p) => p.status === "PUBLISHED");
    } else if (STATE.propertyFilter === "DRAFT") {
      list = list.filter((p) => p.status === "DRAFT");
    }

    if (typeof global.updateProductCountBadge === "function") {
      global.updateProductCountBadge(list.length);
    }

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="px-5 py-10 text-center text-slate-400">No properties or plots found. Click "Add Property / Plot" to publish your first listing.</td></tr>';
      return true;
    }

    tbody.innerHTML = list
      .map((p) => {
        const reMeta = p.metadata?.realEstate || {};
        const attrs = p.attributes || {};
        const tx = (reMeta.transactionType || "sale").toUpperCase();
        const txClass = tx === "RENT" || tx === "LEASE" ? "is-rent" : "is-sale";
        const marketStatus = String(reMeta.status || "available").toUpperCase();
        const marketClass =
          marketStatus === "SOLD" ? "is-sold" : marketStatus === "RESERVED" ? "is-reserved" : marketStatus === "FEATURED" ? "is-featured" : "is-sale";

        const specParts = [];
        if (attrs.location) specParts.push(attrs.location);
        if (attrs.bedrooms !== undefined && attrs.bedrooms !== "") {
          specParts.push(String(attrs.bedrooms) === "0" ? "Bedsitter" : `${attrs.bedrooms} Bed`);
        }
        if (attrs.plot_size || attrs.plotSize) specParts.push(attrs.plot_size || attrs.plotSize);
        if (attrs.title_type || attrs.titleType) specParts.push(attrs.title_type || attrs.titleType);

        const priceText =
          reMeta.period === "month" || tx === "RENT" || tx === "LEASE"
            ? `${formatKes(p.basePrice)} / mo`
            : formatKes(p.basePrice);

        return `
          <tr class="hover:bg-slate-50 transition-colors cursor-pointer" onclick="openEditProductModal(${JSON.stringify(p.id)})">
            <td class="px-5 py-3">
              <div class="flex items-center gap-3">
                ${
                  p.images?.[0]
                    ? `<img src="${esc(p.images[0])}" class="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0" />`
                    : '<div class="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0"><i data-lucide="building-2" class="w-4 h-4"></i></div>'
                }
                <div class="min-w-0">
                  <p class="font-bold text-slate-900 text-sm">${esc(p.title)}</p>
                  <span class="re-admin-pill ${txClass}">${esc(tx)}</span>
                </div>
              </div>
            </td>
            <td class="px-5 py-3 text-xs text-slate-600">${esc(p.categoryName || reMeta.category || "—")}</td>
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
                <button type="button" onclick="openEditProductModal(${JSON.stringify(p.id)})" class="text-xs text-slate-600 hover:text-emerald-700 px-2 py-1 rounded-lg hover:bg-emerald-50">Edit</button>
                <button type="button" onclick="deleteProduct(${JSON.stringify(p.id)}, ${JSON.stringify(p.title)})" class="text-xs text-slate-500 hover:text-red-600 px-2 py-1 rounded-lg hover:bg-red-50">Delete</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    if (global.lucide?.createIcons) global.lucide.createIcons();
    return true;
  }

  function syncPropertyModalUI(isEdit) {
    const titleEl = document.getElementById("product-modal-title");
    if (titleEl) titleEl.textContent = isEdit ? "Edit Property / Plot" : "Add Property / Plot";
    const titleLabel = document.getElementById("product-title-label");
    if (titleLabel) titleLabel.textContent = "Property / Plot Title *";
    const titleInput = document.getElementById("product-title");
    if (titleInput && !titleInput.placeholder) {
      titleInput.placeholder = "e.g. Syokimau 4BR Maisonette or Joska 50x100 Plot";
    }
    const priceLabel = document.getElementById("product-price-label");
    if (priceLabel) priceLabel.textContent = "Listing Price / Monthly Rent (KES) *";
    const compareLabel = document.getElementById("product-compare-price")?.previousElementSibling;
    if (compareLabel) compareLabel.textContent = "Original / Installment Price (optional)";
    const saveBtn = document.getElementById("product-save-btn");
    if (saveBtn && !saveBtn.disabled) {
      saveBtn.innerHTML = '<i data-lucide="save" class="w-4 h-4"></i> Save Property Listing';
    }
    const typeSelect = document.getElementById("product-type");
    if (typeSelect?.parentElement) {
      typeSelect.parentElement.id = "product-type-wrap";
    }
    const attrHeading = document.getElementById("product-attributes-heading");
    if (attrHeading) attrHeading.textContent = "Property Specs (Bedrooms, Plot Size, Title)";
  }

  async function refreshDashboard() {
    const inqRes = await global.apiFetch("/store/inquiries");
    STATE.inquiries = inqRes.ok && Array.isArray(inqRes.data?.data) ? inqRes.data.data : [];

    const all = Array.isArray(global.allProducts) ? global.allProducts : [];
    const activeCount = all.filter((p) => p.status === "PUBLISHED").length;
    const pendingInq = STATE.inquiries.filter((i) => i.status === "NEW" || i.status === "SCHEDULED").length;
    const saleCount = all.filter((p) => (p.metadata?.realEstate?.transactionType || "sale") === "sale").length;
    const rentCount = all.filter((p) => ["rent", "lease"].includes(p.metadata?.realEstate?.transactionType || "")).length;

    const setStat = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };
    setStat("stat-products", activeCount);
    setStat("stat-orders", STATE.inquiries.length);
    setStat("stat-pending", pendingInq);
    setStat("stat-revenue", `${saleCount} Sale · ${rentCount} Rent`);

    const badge = document.getElementById("sidebar-pending-badge");
    if (badge) {
      badge.textContent = String(pendingInq);
      badge.classList.toggle("hidden", pendingInq <= 0);
    }
    const mobBadge = document.getElementById("mobile-nav-orders-badge");
    if (mobBadge) {
      mobBadge.textContent = String(pendingInq);
      mobBadge.classList.toggle("hidden", pendingInq <= 0);
    }

    renderAgencyFocusBanner();
    renderDashboardInquiriesPanel();
    if (global.currentPage === "orders") {
      renderInquiriesPage();
    }
  }

  async function updateInquiryStatus(inquiryId, status) {
    const res = await global.apiFetch(`/store/inquiries/${encodeURIComponent(inquiryId)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const target = STATE.inquiries.find((i) => i.id === inquiryId);
      if (target) target.status = status;
      if (typeof global.showToast === "function") global.showToast("Lead / visit status updated!");
      await refreshDashboard();
    }
  }

  async function init(tenant) {
    STATE.tenant = tenant;
    STATE.initialized = true;
    applyWorkspaceBranding(tenant);
    await refreshDashboard();
    if (global.lucide?.createIcons) global.lucide.createIcons();
  }

  global.Store254RealEstateAdmin = {
    PAGE_TEXT,
    init,
    refreshDashboard,
    renderInquiriesPage,
    renderPropertiesTableOverride,
    syncPropertyModalUI,
    updateInquiryStatus,
  };
})(typeof window !== "undefined" ? window : globalThis);
