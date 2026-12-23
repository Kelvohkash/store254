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
    demoMode: false,
    tenant: null,
    user: null,
    token: null,
    hasSession: false,
    orders: [],
    inquiries: [],
    ordersTab: "ORDERS", // ORDERS | FITTINGS
    orderFilter: "ALL",
    productFilter: "ALL",
    modalImages: [],
    modalSizes: [],
    modalColors: [],
    settingBannerUrl: "",
    settingLogoUrl: "",
  };

  global.allProducts = [];
  global.currentPage = "dashboard";

  function getData() {
    return global.Store254FashionData || {
      CATEGORY_OPTIONS: [],
      SIZE_PRESETS: { apparel: ["S", "M", "L", "XL"], footwear: ["EU 38", "EU 39", "EU 40", "EU 41", "EU 42"], waist: ["30", "32", "34"], free: ["One Size"] },
      COLOR_PRESETS: [{ name: "Charcoal Black", hex: "#1c1917" }],
      FABRIC_OPTIONS: [],
      STYLE_OPTIONS: [],
      DEMO_STORE_CONFIG: { name: "Mavazi Atelier", theme: { primary: "#9a3412" }, contact: {}, templateConfig: {} },
      DEMO_FASHION_ITEMS: [],
      getCategoryLabel: (k) => k,
      resolveColorHex: () => "#1c1917",
      buildFashionArtSvg: () => "",
    };
  }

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
    if (STATE.demoMode) {
      return { ok: false, status: 0, data: { message: "Demo mode" } };
    }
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
    if (el) el.textContent = `${count} piece${count === 1 ? "" : "s"}`;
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

  function resolveFashionCategory(item) {
    const attrs = item?.attributes || {};
    const metaCat = item?.metadata?.fashion?.category || item?.category || attrs.categoryKey;
    const valid = new Set(getData().CATEGORY_OPTIONS.map((c) => c.value));
    if (metaCat && valid.has(String(metaCat))) return String(metaCat);
    if (typeof getData().inferFashionCategory === "function") {
      return getData().inferFashionCategory(item, item?.categoryName || "");
    }
    const text = `${item?.title || ""} ${item?.categoryName || ""}`.toLowerCase();
    if (/sneaker|loafer|mule|sandal|shoe|heel/.test(text)) return "footwear";
    if (/hoodie|streetwear|cargo|denim/.test(text)) return "streetwear";
    if (/tote|bag|belt|wallet|scarf/.test(text)) return "accessories";
    if (/suit|bespoke|tailor/.test(text)) return "custom-tailoring";
    if (/shirt|chino|men/.test(text)) return "menswear";
    return "womenswear";
  }

  function normalizeItemToProductView(item) {
    const attrs = item?.attributes || {};
    const faMeta = item?.metadata?.fashion || {};
    const category = resolveFashionCategory(item);
    const sizes = Array.isArray(item.sizes)
      ? item.sizes
      : Array.isArray(attrs.sizes)
        ? attrs.sizes
        : typeof attrs.size === "string" && attrs.size
          ? attrs.size.split(",").map((s) => s.trim()).filter(Boolean)
          : ["S", "M", "L"];
    const colors = Array.isArray(item.colors)
      ? item.colors
      : Array.isArray(attrs.colors)
        ? attrs.colors
        : typeof attrs.color === "string" && attrs.color
          ? attrs.color.split(",").map((c) => ({ name: c.trim(), hex: getData().resolveColorHex(c.trim()) }))
          : [{ name: "Charcoal Black", hex: "#1c1917" }];
    const images = Array.isArray(item.images) && item.images.length
      ? item.images
      : Array.isArray(item.media?.images)
        ? item.media.images
        : [];
    return {
      ...item,
      category,
      categoryLabel: getData().getCategoryLabel(category),
      basePrice: Number(item.basePrice ?? item.price ?? 0),
      compareAtPrice: item.compareAtPrice ? Number(item.compareAtPrice) : undefined,
      stockQuantity: Number(item.stockQuantity ?? 10),
      sizes,
      colors,
      fabric: faMeta.fabric || attrs.fabric || attrs.material || item.fabric || "Premium Blend",
      style: faMeta.style || attrs.style || item.style || "Afro-Contemporary",
      fitNote: faMeta.fitNote || attrs.fitNote || attrs.fit || item.fitNote || "",
      careNote: faMeta.careNote || attrs.careNote || item.careNote || "",
      badge: faMeta.badge || attrs.badge || item.badge || "",
      images,
      status: item.status || "PUBLISHED",
    };
  }

  const PAGE_META = {
    dashboard: ["Atelier Overview", "Track lookbook pieces, low-stock sizes, orders & bespoke fittings"],
    products: ["Garments & Footwear", "Publish dresses, linen shirts, sneakers, loafers, bags & bespoke pieces"],
    categories: ["Collections & Sizing", "Configure visible collections, size systems, fabrics & 48h exchange policy"],
    orders: ["Orders & Fittings", "Fulfill customer orders via Nairobi boda or parcel and follow up on bespoke fittings"],
    settings: ["Atelier Settings", "Customize lookbook hero, logo, showroom contacts & brand colour"],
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

    if (target === "products") renderProducts();
    if (target === "categories") renderCollectionsPanel();
    if (target === "orders") renderOrdersPage();
    if (target === "dashboard") refreshDashboard();
    if (target === "settings") populateSettingsForm();
  }
  global.showPage = showPage;

  function renderFocusBanner() {
    const banner = document.getElementById("fa-admin-focus-banner");
    if (!banner) return;
    const cfg = STATE.tenant?.settings?.templateConfig || getData().DEMO_STORE_CONFIG.templateConfig || {};
    const activeCats = (cfg.categories || ["womenswear", "menswear", "footwear"]).map((c) =>
      getData().getCategoryLabel(c)
    );
    const exchangeH = Number(cfg.exchangeWindowHours || 48);

    banner.innerHTML = `
      <div style="min-width:0">
        <div style="font-size:0.78rem;font-weight:800;color:#171412;margin-bottom:0.35rem">
          Fashion Atelier Focus ${STATE.demoMode ? '<span class="fa-admin-pill is-pending" style="margin-left:0.4rem">Demo Mode</span>' : ""}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:0.35rem">
          ${activeCats.map((c) => `<span class="fa-admin-chip">${esc(c)}</span>`).join("")}
          <span class="fa-admin-chip" style="border-style:dashed">${exchangeH}h Exchange</span>
        </div>
      </div>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap">
        <button type="button" onclick="openCreator('womenswear')" class="btn-primary text-xs">+ Add Garment</button>
        <button type="button" onclick="openCreator('footwear')" class="btn-secondary text-xs">+ Add Footwear</button>
        <button type="button" onclick="showPage('categories')" class="btn-secondary text-xs">Collections &amp; Sizing</button>
      </div>
    `;
  }

  function renderOrderRowHtml(order) {
    const waHref = buildWaHref(
      order.customerPhone,
      `Habari ${order.customerName}, update from ${STATE.tenant?.name || "Mavazi Atelier"} regarding order #${order.orderNumber || order.id}.`
    );
    const items = order.items || order.orderItems || [];
    const summaryText = items
      .map((it) => `${it.title || it.itemTitle || "Piece"} x${it.quantity || 1}`)
      .join(", ");
    const addressText = order.shippingAddress?.address || order.deliveryAddress || "";

    return `
      <div class="fa-admin-order-card mb-2.5">
        <div style="min-width:0;flex:1">
          <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap">
            <strong style="font-size:0.9rem;color:#171412">#${esc(order.orderNumber || String(order.id).slice(0, 8).toUpperCase())}</strong>
            <span style="font-size:0.86rem;font-weight:700;color:#171412">${esc(order.customerName)}</span>
            <span class="fa-admin-pill ${order.paymentStatus === "PAID" ? "is-paid" : "is-pending"}">${esc(order.paymentMethod === "MPESA" ? "M-Pesa" : "Pay on Delivery")} &middot; ${esc(order.paymentStatus || "PENDING")}</span>
          </div>
          <div style="font-size:0.78rem;color:#475569;margin-top:0.25rem">
            <strong>Total:</strong> ${formatKes(order.totalAmount)}
            ${summaryText ? ` &middot; ${esc(summaryText)}` : ""}
            ${addressText ? ` &middot; <strong>Deliver:</strong> ${esc(addressText)}` : ""}
            ${order.notes ? ` &middot; <em>${esc(order.notes)}</em>` : ""}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap">
          ${order.customerPhone ? `<a href="tel:${esc(order.customerPhone)}" class="btn-secondary text-xs" style="padding:0.35rem 0.65rem">Call</a>` : ""}
          ${waHref ? `<a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="btn-secondary text-xs" style="padding:0.35rem 0.65rem;color:#15803d;border-color:#bbf7d0">WhatsApp</a>` : ""}
          ${
            order.paymentStatus !== "PAID"
              ? `<button type="button" onclick="markFashionOrderPaid(${JSON.stringify(order.id)})" class="btn-secondary text-xs" style="padding:0.35rem 0.6rem">Mark Paid</button>`
              : ""
          }
          <select onchange="updateFashionOrderStatus(${JSON.stringify(order.id)}, this.value)" class="input text-xs py-1 w-auto" ${order.status === "COMPLETED" || order.status === "CANCELLED" ? "disabled" : ""}>
            ${["PENDING_PAYMENT", "PROCESSING", "SHIPPED", "COMPLETED", "CANCELLED"]
              .map((st) => `<option value="${st}" ${order.status === st ? "selected" : ""}>${st}</option>`)
              .join("")}
          </select>
        </div>
      </div>
    `;
  }

  function renderInquiryRowHtml(inq) {
    const waHref = buildWaHref(
      inq.customerPhone,
      `Habari ${inq.customerName}, following up from ${STATE.tenant?.name || "Mavazi Atelier"} on your fitting/styling request.`
    );
    return `
      <div class="fa-admin-order-card mb-2.5">
        <div style="min-width:0;flex:1">
          <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap">
            <strong style="font-size:0.9rem;color:#171412">${esc(inq.customerName)}</strong>
            <span class="fa-admin-pill is-bespoke">FITTING / BESPOKE</span>
            <span style="font-size:0.75rem;color:#64748b">${esc(inq.customerPhone)}</span>
          </div>
          <div style="font-size:0.78rem;color:#475569;margin-top:0.25rem">
            ${inq.preferredDate ? `<strong>Preferred Date:</strong> ${esc(inq.preferredDate)} ${esc(inq.preferredTime || "")} &middot; ` : ""}
            ${esc(inq.message || "Custom measurement & styling inquiry")}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap">
          <a href="tel:${esc(inq.customerPhone)}" class="btn-secondary text-xs" style="padding:0.35rem 0.65rem">Call</a>
          ${waHref ? `<a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="btn-secondary text-xs" style="padding:0.35rem 0.65rem;color:#15803d;border-color:#bbf7d0">WhatsApp</a>` : ""}
          <select onchange="updateFittingStatus(${JSON.stringify(inq.id)}, this.value)" class="input text-xs py-1 w-auto">
            ${["NEW", "CONTACTED", "SCHEDULED", "COMPLETED", "CLOSED"]
              .map((st) => `<option value="${st}" ${inq.status === st ? "selected" : ""}>${st}</option>`)
              .join("")}
          </select>
        </div>
      </div>
    `;
  }

  function renderOrdersPage() {
    const pageOrders = document.getElementById("page-orders");
    if (!pageOrders) return;

    const filteredOrders = STATE.orders.filter((o) =>
      STATE.orderFilter === "ALL" ? true : o.status === STATE.orderFilter
    );

    pageOrders.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div class="flex gap-2">
          <button type="button" onclick="setOrdersTab('ORDERS')" class="text-xs ${STATE.ordersTab === "ORDERS" ? "btn-primary" : "btn-secondary"}">Customer Orders (${STATE.orders.length})</button>
          <button type="button" onclick="setOrdersTab('FITTINGS')" class="text-xs ${STATE.ordersTab === "FITTINGS" ? "btn-primary" : "btn-secondary"}">Bespoke &amp; Fittings (${STATE.inquiries.length})</button>
        </div>
        ${
          STATE.ordersTab === "ORDERS"
            ? `<div class="flex gap-1.5 flex-wrap">
                ${[
                  ["ALL", "All"],
                  ["PENDING_PAYMENT", "Awaiting Pay"],
                  ["PROCESSING", "Processing"],
                  ["SHIPPED", "Dispatched"],
                  ["COMPLETED", "Delivered"],
                ]
                  .map(
                    ([k, lbl]) =>
                      `<button type="button" onclick="setOrderFilter('${k}')" class="text-xs ${STATE.orderFilter === k ? "btn-primary" : "btn-secondary"}">${esc(lbl)}</button>`
                  )
                  .join("")}
              </div>`
            : ""
        }
      </div>
      <div>
        ${
          STATE.ordersTab === "FITTINGS"
            ? STATE.inquiries.length
              ? STATE.inquiries.map(renderInquiryRowHtml).join("")
              : '<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-400">No bespoke fitting requests yet.</div>'
            : filteredOrders.length
              ? filteredOrders.map(renderOrderRowHtml).join("")
              : '<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-400">No orders match this status.</div>'
        }
      </div>
    `;
  }

  global.setOrdersTab = (tab) => {
    STATE.ordersTab = tab;
    renderOrdersPage();
  };
  global.setOrderFilter = (f) => {
    STATE.orderFilter = f;
    renderOrdersPage();
  };

  global.updateFashionOrderStatus = async (orderId, nextStatus) => {
    if (STATE.demoMode) {
      const o = STATE.orders.find((x) => x.id === orderId);
      if (o) o.status = nextStatus;
      showToast(`Order updated to ${nextStatus}`);
      await refreshDashboard();
      return;
    }
    if (!["PROCESSING", "SHIPPED", "CANCELLED"].includes(nextStatus)) {
      showToast("Delivered status is confirmed by customer delivery code.", true);
      return;
    }
    const res = await apiFetch(`/orders/${encodeURIComponent(orderId)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      const o = STATE.orders.find((x) => x.id === orderId);
      if (o) o.status = nextStatus;
      showToast(`Order updated to ${nextStatus}`);
      await refreshDashboard();
    } else {
      showToast(apiErrorMessage(res, "Could not update order status."), true);
    }
  };

  global.markFashionOrderPaid = async (orderId) => {
    if (STATE.demoMode) {
      const o = STATE.orders.find((x) => x.id === orderId);
      if (o) o.paymentStatus = "PAID";
      showToast("Payment recorded as PAID.");
      await refreshDashboard();
      return;
    }
    const res = await apiFetch(`/orders/${encodeURIComponent(orderId)}/payment-status`, {
      method: "PATCH",
      body: JSON.stringify({ paymentStatus: "PAID" }),
    });
    if (res.ok) {
      const o = STATE.orders.find((x) => x.id === orderId);
      if (o) o.paymentStatus = "PAID";
      showToast("Payment marked as PAID.");
      await refreshDashboard();
    } else {
      showToast(apiErrorMessage(res, "Could not record payment."), true);
    }
  };

  global.updateFittingStatus = async (id, status) => {
    if (STATE.demoMode) {
      const target = STATE.inquiries.find((i) => i.id === id);
      if (target) target.status = status;
      showToast("Fitting status updated!");
      await refreshDashboard();
      return;
    }
    const res = await apiFetch(`/store/inquiries/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const target = STATE.inquiries.find((i) => i.id === id);
      if (target) target.status = status;
      showToast("Fitting status updated!");
      await refreshDashboard();
    }
  };

  function renderProducts() {
    const tbody = document.getElementById("products-table-body");
    if (!tbody) return;

    const q = (document.getElementById("product-search")?.value || "").trim().toLowerCase();
    const list = (global.allProducts || [])
      .map(normalizeItemToProductView)
      .filter((p) => {
        if (q) {
          const hay = `${p.title} ${p.sku || ""} ${p.fabric} ${p.style} ${p.sizes.join(" ")} ${p.categoryLabel}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (STATE.productFilter === "LOW_STOCK") return p.stockQuantity < 5;
        if (STATE.productFilter === "DRAFT") return p.status === "DRAFT";
        if (STATE.productFilter !== "ALL") return p.category === STATE.productFilter;
        return true;
      });

    global.updateProductCountBadge(list.length);

    if (!list.length) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="px-5 py-10 text-center text-slate-400">No garments or shoes match this filter. Click "+ Add Garment" or "+ Add Footwear" above.</td></tr>';
      return;
    }

    tbody.innerHTML = list
      .map((p) => {
        const pillCls = p.category === "custom-tailoring" ? "is-bespoke" : `is-${p.category}`;
        const thumb = p.images?.[0] || getData().buildFashionArtSvg(p.category, "#9a3412", p.title, p.colors?.[0]?.hex || "#1c1917");
        const lowStock = p.stockQuantity < 5;

        return `
          <tr class="hover:bg-slate-50 transition-colors cursor-pointer" onclick="openProductModal(${esc(JSON.stringify(p.id))})">
            <td class="px-5 py-3">
              <div class="flex items-center gap-3">
                <img src="${esc(thumb)}" class="w-10 h-12 rounded-lg object-cover border border-slate-200 shrink-0" alt="" />
                <div class="min-w-0">
                  <p class="font-bold text-slate-900 text-sm">${esc(p.title)}</p>
                  <div class="flex items-center gap-1.5 mt-0.5">
                    <span class="text-[11px] text-slate-500">${esc(p.fabric)}</span>
                    ${p.badge ? `<span class="fa-admin-pill ${pillCls}">${esc(p.badge)}</span>` : ""}
                  </div>
                </div>
              </div>
            </td>
            <td class="px-5 py-3">
              <span class="fa-admin-pill ${pillCls}">${esc(p.categoryLabel)}</span>
            </td>
            <td class="px-5 py-3 text-sm font-bold text-slate-900">
              ${formatKes(p.basePrice)}
              ${p.compareAtPrice > p.basePrice ? `<div class="text-[11px] text-slate-400 line-through">${formatKes(p.compareAtPrice)}</div>` : ""}
            </td>
            <td class="px-5 py-3 text-xs text-slate-600">
              <div class="font-semibold">${esc(p.sizes.slice(0, 4).join(", "))}${p.sizes.length > 4 ? ` +${p.sizes.length - 4}` : ""}</div>
              <div class="flex items-center gap-1 mt-1">
                ${p.colors.slice(0, 4).map((c) => `<span style="width:10px;height:10px;border-radius:9999px;background:${esc(c.hex)};border:1px solid rgba(0,0,0,0.2);display:inline-block" title="${esc(c.name)}"></span>`).join("")}
                <span class="text-[11px] text-slate-500 ml-1">${esc(p.colors[0]?.name || "")}</span>
              </div>
            </td>
            <td class="px-5 py-3">
              <span class="fa-admin-pill ${lowStock ? "is-low" : "is-paid"}">${p.stockQuantity} in stock</span>
              <div class="text-[10px] text-slate-400 mt-0.5">${esc(p.status)}</div>
            </td>
            <td class="px-5 py-3 text-right" onclick="event.stopPropagation()">
              <div class="inline-flex items-center gap-1.5">
                <button type="button" onclick="openProductModal(${esc(JSON.stringify(p.id))})" class="text-xs text-slate-600 hover:text-amber-800 px-2 py-1 rounded-lg hover:bg-amber-50">Edit</button>
                <button type="button" onclick="deleteProduct(${esc(JSON.stringify(p.id))}, ${esc(JSON.stringify(p.title))})" class="text-xs text-slate-500 hover:text-red-600 px-2 py-1 rounded-lg hover:bg-red-50">Delete</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }
  global.filterProducts = renderProducts;

  async function loadProducts() {
    if (STATE.demoMode) {
      renderProducts();
      await refreshDashboard();
      return;
    }
    const res = await apiFetch("/items?limit=200&includeAll=true");
    global.allProducts = res.ok ? res.data?.data?.items || res.data?.data || [] : [];
    renderProducts();
    await refreshDashboard();
  }
  global.loadProducts = loadProducts;

  global.deleteProduct = async (id, title) => {
    if (!confirm(`Delete "${title}"?`)) return;
    if (STATE.demoMode) {
      global.allProducts = (global.allProducts || []).filter((p) => p.id !== id);
      showToast("Piece deleted (demo mode).");
      await loadProducts();
      return;
    }
    const res = await apiFetch(`/items/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      showToast("Piece deleted.");
      await loadProducts();
    } else {
      showToast(apiErrorMessage(res, "Could not delete piece."), true);
    }
  };

  function renderCollectionsPanel() {
    const panel = document.getElementById("fa-auto-categories-panel");
    if (!panel) return;
    const data = getData();
    const cfg = STATE.tenant?.settings?.templateConfig || data.DEMO_STORE_CONFIG.templateConfig || {};
    const activeCats = new Set(cfg.categories || data.CATEGORY_OPTIONS.map((c) => c.value));
    const activeSizes = new Set(cfg.sizeSystems || ["apparel-alpha", "footwear-eu", "free-size"]);

    panel.innerHTML = `
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 class="text-sm font-black text-slate-900">Collections &amp; Sizing Systems</h3>
          <p class="text-xs text-slate-500 mt-0.5">Choose which fashion collections and size standards your Nairobi lookbook highlights.</p>
        </div>
        <button type="button" onclick="saveCollectionsConfig()" class="btn-primary text-xs">Save Collections &amp; Sizing</button>
      </div>
      <div class="fa-auto-cat-grid">
        ${data.CATEGORY_OPTIONS.map(
          (cat) => `
            <label class="fa-auto-cat-card flex items-start gap-2.5 cursor-pointer">
              <input type="checkbox" name="fa-cfg-cat" value="${esc(cat.value)}" ${activeCats.has(cat.value) ? "checked" : ""} class="mt-0.5 rounded border-slate-300 text-amber-800" />
              <div>
                <div class="text-xs font-black text-slate-900">${esc(cat.label)}</div>
                <div class="text-[11px] text-slate-500 mt-0.5">${
                  cat.value === "footwear"
                    ? "EU 36 – 45 sneakers, loafers, mules & sandals"
                    : cat.value === "custom-tailoring"
                      ? "Made-to-measure fittings & bridal/corporate suits"
                      : "Apparel sizing XS – XXL with fabric & color swatches"
                }</div>
              </div>
            </label>
          `
        ).join("")}
      </div>
      <div class="mt-4 pt-3 border-t border-slate-200 flex flex-wrap gap-2.5 items-center text-xs">
        <span class="font-bold text-slate-700">Size Standards:</span>
        ${[
          ["apparel-alpha", "Apparel (XS–XXL)"],
          ["footwear-eu", "Footwear (EU 36–45)"],
          ["waist-inches", "Waist (28–40)"],
          ["free-size", "One Size / Custom"],
        ]
          .map(
            ([val, lbl]) => `
              <label class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 cursor-pointer">
                <input type="checkbox" name="fa-cfg-size" value="${val}" ${activeSizes.has(val) ? "checked" : ""} />
                <span class="font-semibold text-slate-800">${esc(lbl)}</span>
              </label>
            `
          )
          .join("")}
      </div>
    `;
  }

  global.saveCollectionsConfig = async () => {
    const categories = Array.from(document.querySelectorAll('input[name="fa-cfg-cat"]:checked')).map((el) => el.value);
    const sizeSystems = Array.from(document.querySelectorAll('input[name="fa-cfg-size"]:checked')).map((el) => el.value);
    if (!categories.length) {
      showToast("Select at least one fashion collection.", true);
      return;
    }
    const existingCfg = STATE.tenant?.settings?.templateConfig || {};
    const nextCfg = { ...existingCfg, categories, sizeSystems: sizeSystems.length ? sizeSystems : ["apparel-alpha"] };

    if (STATE.demoMode) {
      if (STATE.tenant?.settings) STATE.tenant.settings.templateConfig = nextCfg;
      showToast("Collections & sizing updated (demo mode).");
      renderFocusBanner();
      return;
    }

    const res = await apiFetch("/store/settings", {
      method: "PATCH",
      body: JSON.stringify({ settings: { templateConfig: nextCfg } }),
    });
    if (res.ok) {
      if (STATE.tenant?.settings) STATE.tenant.settings.templateConfig = nextCfg;
      showToast("Collections & sizing synced!");
      renderFocusBanner();
    } else {
      showToast(apiErrorMessage(res, "Could not update collections."), true);
    }
  };

  function renderModalSizes() {
    const wrap = document.getElementById("fa-prod-sizes-wrap");
    if (!wrap) return;
    const presets = getData().SIZE_PRESETS;
    const cat = document.getElementById("fa-prod-category")?.value || "womenswear";
    const pool = Array.from(
      new Set([
        ...(cat === "footwear" ? presets.footwear : cat === "accessories" ? presets.free : presets.apparel),
        ...STATE.modalSizes,
      ])
    );
    const active = new Set(STATE.modalSizes);
    wrap.innerHTML = pool
      .map(
        (sz) =>
          `<button type="button" onclick="toggleModalSize(${esc(JSON.stringify(sz))})" class="fa-size-toggle ${active.has(sz) ? "is-active" : ""}">${esc(sz)}</button>`
      )
      .join("");
  }

  global.applySizePreset = (presetKey) => {
    const presets = getData().SIZE_PRESETS;
    STATE.modalSizes = (presets[presetKey] || presets.apparel).slice();
    renderModalSizes();
  };

  global.toggleModalSize = (sz) => {
    const idx = STATE.modalSizes.indexOf(sz);
    if (idx >= 0) STATE.modalSizes.splice(idx, 1);
    else STATE.modalSizes.push(sz);
    renderModalSizes();
  };

  global.addCustomSize = () => {
    const inp = document.getElementById("fa-prod-custom-size");
    const val = (inp?.value || "").trim();
    if (!val) return;
    if (!STATE.modalSizes.includes(val)) STATE.modalSizes.push(val);
    if (inp) inp.value = "";
    renderModalSizes();
  };

  function renderModalColors() {
    const wrap = document.getElementById("fa-prod-colors-wrap");
    if (!wrap) return;
    const presets = getData().COLOR_PRESETS || [];
    const pool = [...presets];
    for (const c of STATE.modalColors) {
      if (!pool.some((p) => p.name.toLowerCase() === c.name.toLowerCase())) {
        pool.push(c);
      }
    }
    const activeNames = new Set(STATE.modalColors.map((c) => c.name.toLowerCase()));
    wrap.innerHTML = pool
      .map((c) => {
        const on = activeNames.has(c.name.toLowerCase());
        return `<button type="button" onclick="toggleModalColor(${esc(JSON.stringify(c.name))}, ${esc(JSON.stringify(c.hex))})" class="fa-swatch-chip ${on ? "is-active" : ""}">
          <span style="width:11px;height:11px;border-radius:9999px;background:${esc(c.hex)};border:1px solid rgba(0,0,0,0.2)"></span>
          <span>${esc(c.name)}</span>
        </button>`;
      })
      .join("");
  }

  global.toggleModalColor = (name, hex) => {
    const idx = STATE.modalColors.findIndex((c) => c.name.toLowerCase() === name.toLowerCase());
    if (idx >= 0) STATE.modalColors.splice(idx, 1);
    else STATE.modalColors.push({ name, hex: hex || getData().resolveColorHex(name) });
    renderModalColors();
  };

  global.addCustomColor = () => {
    const inp = document.getElementById("fa-prod-custom-color");
    const name = (inp?.value || "").trim();
    if (!name) return;
    if (!STATE.modalColors.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      STATE.modalColors.push({ name, hex: getData().resolveColorHex(name) });
    }
    if (inp) inp.value = "";
    renderModalColors();
  };

  function renderModalPhotos() {
    const strip = document.getElementById("fa-prod-photo-strip");
    if (!strip) return;
    strip.innerHTML = STATE.modalImages
      .map(
        (url, idx) => `
          <div class="fa-photo-thumb">
            <img src="${esc(url)}" alt="Piece photo ${idx + 1}" />
            <button type="button" class="fa-photo-remove" onclick="removeFashionModalPhoto(${idx})">×</button>
          </div>
        `
      )
      .join("");
  }
  global.removeFashionModalPhoto = (idx) => {
    STATE.modalImages.splice(idx, 1);
    renderModalPhotos();
  };

  function openProductModal(itemId = null, presetCategory = "womenswear") {
    const modal = document.getElementById("fa-product-modal");
    const form = document.getElementById("fa-product-form");
    const errEl = document.getElementById("fa-prod-error");
    if (!modal || !form) return;
    errEl?.classList.add("hidden");
    form.reset();

    const fabricList = document.getElementById("fa-fabric-list");
    if (fabricList) {
      fabricList.innerHTML = (getData().FABRIC_OPTIONS || []).map((f) => `<option value="${esc(f)}"></option>`).join("");
    }
    const styleList = document.getElementById("fa-style-list");
    if (styleList) {
      styleList.innerHTML = (getData().STYLE_OPTIONS || []).map((s) => `<option value="${esc(s)}"></option>`).join("");
    }

    const raw = itemId ? (global.allProducts || []).find((p) => p.id === itemId) : null;
    const item = raw ? normalizeItemToProductView(raw) : null;

    document.getElementById("fa-prod-id").value = item ? item.id : "";
    document.getElementById("fa-prod-modal-title").textContent = item ? `Edit: ${item.title}` : "Add Fashion Piece";

    if (item) {
      document.getElementById("fa-prod-category").value = item.category;
      document.getElementById("fa-prod-badge").value = item.badge || "";
      document.getElementById("fa-prod-status").value = item.status || "PUBLISHED";
      document.getElementById("fa-prod-title").value = item.title || "";
      document.getElementById("fa-prod-sku").value = item.sku || "";
      document.getElementById("fa-prod-price").value = String(item.basePrice || "");
      document.getElementById("fa-prod-compare").value = item.compareAtPrice ? String(item.compareAtPrice) : "";
      document.getElementById("fa-prod-stock").value = String(item.stockQuantity ?? 10);
      document.getElementById("fa-prod-fabric").value = item.fabric || "";
      document.getElementById("fa-prod-style").value = item.style || "";
      document.getElementById("fa-prod-fit").value = item.fitNote || "";
      document.getElementById("fa-prod-care").value = item.careNote || "";
      document.getElementById("fa-prod-desc").value = item.description || "";
      STATE.modalSizes = item.sizes.slice();
      STATE.modalColors = item.colors.slice();
      STATE.modalImages = item.images.slice(0, 5);
    } else {
      document.getElementById("fa-prod-category").value = presetCategory;
      document.getElementById("fa-prod-status").value = "PUBLISHED";
      document.getElementById("fa-prod-stock").value = "12";
      STATE.modalSizes = presetCategory === "footwear" ? ["EU 39", "EU 40", "EU 41", "EU 42"] : presetCategory === "accessories" ? ["One Size"] : ["S", "M", "L", "XL"];
      STATE.modalColors = [{ name: "Charcoal Black", hex: "#1c1917" }];
      STATE.modalImages = [];
    }

    renderModalSizes();
    renderModalColors();
    renderModalPhotos();
    document.getElementById("fa-prod-upload-status").textContent = `${STATE.modalImages.length}/5 photo(s) attached.`;
    modal.classList.remove("hidden");
  }
  global.openProductModal = openProductModal;

  function closeProductModal() {
    document.getElementById("fa-product-modal")?.classList.add("hidden");
  }
  global.closeProductModal = closeProductModal;

  global.openCreator = (cat = "womenswear") => openProductModal(null, cat);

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

  async function handleProductPhotoUpload(ev) {
    const files = Array.from(ev.target?.files || []);
    ev.target.value = "";
    if (!files.length) return;
    const statusEl = document.getElementById("fa-prod-upload-status");
    const batch = files.slice(0, Math.max(0, 5 - STATE.modalImages.length));

    if (STATE.demoMode) {
      for (const file of batch) {
        const url = URL.createObjectURL(file);
        STATE.modalImages.push(url);
      }
      if (statusEl) statusEl.textContent = `${STATE.modalImages.length}/5 photo(s) ready (demo preview).`;
      renderModalPhotos();
      return;
    }

    if (statusEl) statusEl.textContent = "Uploading optimized photos...";
    let failedCount = 0;
    for (const rawFile of batch) {
      const uploadFile = await optimizeUploadFile(rawFile, "product");
      const fd = new FormData();
      fd.append("file", uploadFile);
      const res = await apiFetch("/store/settings/media", { method: "POST", body: fd });
      const url = res?.data?.data?.url || res?.data?.url;
      if (res.ok && url) STATE.modalImages.push(url);
      else {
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
    if (!STATE.demoMode) {
      const [ordRes, inqRes] = await Promise.all([apiFetch("/orders?limit=100"), apiFetch("/store/inquiries")]);
      STATE.orders = ordRes.ok ? ordRes.data?.data?.orders || ordRes.data?.data || [] : [];
      STATE.inquiries = inqRes.ok && Array.isArray(inqRes.data?.data) ? inqRes.data.data : [];
    }

    const all = (global.allProducts || []).map(normalizeItemToProductView);
    const activeCount = all.filter((p) => p.status === "PUBLISHED").length;
    const pendingOrd = STATE.orders.filter((o) => o.status === "PENDING_PAYMENT" || o.status === "PROCESSING").length;
    const apparelCount = all.filter((p) => ["womenswear", "menswear", "streetwear", "custom-tailoring"].includes(p.category)).length;
    const shoeCount = all.filter((p) => p.category === "footwear").length;
    const lowStockCount = all.filter((p) => p.stockQuantity < 5).length;

    const setStat = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };
    setStat("stat-products", activeCount);
    setStat("stat-orders", STATE.orders.length + STATE.inquiries.length);
    setStat("stat-pending", pendingOrd);
    setStat("stat-revenue", `${apparelCount}A · ${shoeCount}S · ${lowStockCount} Low`);

    const badge = document.getElementById("sidebar-pending-badge");
    if (badge) {
      badge.textContent = String(pendingOrd);
      badge.classList.toggle("hidden", pendingOrd <= 0);
    }

    renderFocusBanner();
    const recentBody = document.getElementById("dashboard-recent-orders");
    if (recentBody) {
      const combined = [
        ...STATE.orders.slice(0, 4).map((o) => renderOrderRowHtml(o)),
        ...STATE.inquiries.slice(0, 2).map((i) => renderInquiryRowHtml(i)),
      ];
      recentBody.innerHTML = combined.length
        ? combined.join("")
        : '<div class="text-center py-6 text-xs text-slate-400">No orders or bespoke fitting requests yet.</div>';
    }
    if (global.currentPage === "orders") renderOrdersPage();
  }
  global.Store254FashionAdmin = { refreshDashboard };

  function renderSettingMediaPreviews() {
    const bPrev = document.getElementById("fa-set-banner-preview");
    const lPrev = document.getElementById("fa-set-logo-preview");
    if (bPrev) {
      bPrev.innerHTML = STATE.settingBannerUrl
        ? `<img src="${esc(STATE.settingBannerUrl)}" alt="Lookbook Banner" class="w-full h-full object-cover" />`
        : "No banner uploaded";
    }
    if (lPrev) {
      lPrev.innerHTML = STATE.settingLogoUrl
        ? `<img src="${esc(STATE.settingLogoUrl)}" alt="Atelier Logo" class="h-full object-contain p-2" />`
        : "No logo uploaded";
    }
  }

  function populateSettingsForm() {
    if (!STATE.tenant) return;
    const s = STATE.tenant.settings || {};
    const cfg = s.templateConfig || {};
    const setV = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = v ?? "";
    };
    setV("fa-hero-tagline-input", s.tagline || "");
    setV("fa-hero-desc-input", s.description || "");
    setV("fa-set-name", STATE.tenant.name || "");
    setV("fa-set-color", s.primaryColor || "#9a3412");
    setV("fa-set-phone", s.contactPhone || STATE.tenant.contact?.phone || "");
    setV("fa-set-whatsapp", s.socialLinks?.whatsapp || STATE.tenant.contact?.whatsapp || "");
    setV("fa-set-email", s.contactEmail || STATE.tenant.contact?.email || "");
    setV("fa-set-address", s.physicalAddress || STATE.tenant.contact?.address || "");
    setV("fa-set-hours", s.businessHours?.weekdays || STATE.tenant.contact?.hours || "");
    setV("fa-set-exchange", cfg.exchangeWindowHours ?? 48);
    const bespokeCb = document.getElementById("fa-set-bespoke");
    if (bespokeCb) bespokeCb.checked = cfg.enableCustomTailoring !== false;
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
    if (STATE.demoMode) {
      const url = URL.createObjectURL(file);
      if (kind === "banner") STATE.settingBannerUrl = url;
      if (kind === "logo") STATE.settingLogoUrl = url;
      renderSettingMediaPreviews();
      showToast("Preview updated (demo mode).");
      return;
    }
    const uploadFile = await optimizeUploadFile(file, kind === "banner" ? "banner" : "logo");
    const fd = new FormData();
    fd.append("file", uploadFile);
    const res = await apiFetch("/store/settings/media", { method: "POST", body: fd });
    const url = res?.data?.data?.url || res?.data?.url;
    if (res.ok && url) {
      if (kind === "banner") STATE.settingBannerUrl = url;
      if (kind === "logo") STATE.settingLogoUrl = url;
      renderSettingMediaPreviews();
      showToast(`${kind === "banner" ? "Banner" : "Logo"} uploaded! Click Save Settings to apply.`);
    } else {
      showToast(apiErrorMessage(res, "Upload failed."), true);
    }
  }

  async function bootApp(user) {
    STATE.user = user;
    STATE.hasSession = true;
    document.getElementById("login-screen")?.classList.add("hidden");
    document.getElementById("app-shell")?.classList.remove("hidden");

    const nameEl = document.getElementById("sidebar-user-name");
    const roleEl = document.getElementById("sidebar-user-role");
    if (nameEl) nameEl.textContent = user.fullName || user.email || "Owner";
    if (roleEl) roleEl.textContent = user.role || "OWNER";

    if (!STATE.demoMode) {
      const storeRes = await apiFetch("/store");
      if (storeRes.ok && storeRes.data?.data) {
        STATE.tenant = storeRes.data.data;
      }
    }

    const sName = document.getElementById("sidebar-store-name");
    if (sName) sName.textContent = STATE.tenant?.name || "Mavazi Atelier";
    document.documentElement.style.setProperty(
      "--fa-admin-primary",
      STATE.tenant?.settings?.primaryColor || "#9a3412"
    );
    populateSettingsForm();

    await loadProducts();
    renderCollectionsPanel();
    if (global.lucide?.createIcons) global.lucide.createIcons();
  }

  global.enterDemoMode = async () => {
    const data = getData();
    const demoStore = data.DEMO_STORE_CONFIG || {};
    STATE.demoMode = true;
    STATE.tenant = {
      id: demoStore.id || "demo-mavazi-atelier",
      name: demoStore.name || "Mavazi Atelier Nairobi",
      businessType: "FASHION",
      settings: {
        tagline: demoStore.tagline,
        description: demoStore.description,
        primaryColor: demoStore.theme?.primary || "#9a3412",
        contactPhone: demoStore.contact?.phone,
        contactEmail: demoStore.contact?.email,
        physicalAddress: demoStore.contact?.address,
        socialLinks: { whatsapp: demoStore.contact?.whatsapp },
        businessHours: { weekdays: demoStore.contact?.hours },
        templateId: "fashion-design",
        templateConfig: { ...(demoStore.templateConfig || {}) },
      },
    };
    global.allProducts = (data.DEMO_FASHION_ITEMS || []).map((item) => ({
      ...item,
      basePrice: item.price,
      images: item.media?.images || [],
      status: "PUBLISHED",
    }));
    STATE.orders = [
      {
        id: "demo-ord-1",
        orderNumber: "ORD-FA204",
        customerName: "Faith Wambui",
        customerPhone: "+254722114455",
        totalAmount: 5050,
        paymentMethod: "MPESA",
        paymentStatus: "PAID",
        status: "PROCESSING",
        deliveryAddress: "Kilimani, Rose Ave near Yaya Centre",
        items: [{ title: "Swahili Sunset Kitenge Maxi Wrap Dress (M, Crimson & Gold)", quantity: 1 }],
      },
      {
        id: "demo-ord-2",
        orderNumber: "ORD-FA205",
        customerName: "Brian Kiprop",
        customerPhone: "+254710998877",
        totalAmount: 8050,
        paymentMethod: "CASH_ON_DELIVERY",
        paymentStatus: "PENDING",
        status: "PENDING_PAYMENT",
        deliveryAddress: "Westlands, Ring Road",
        items: [{ title: "Kimathi Executive Leather Penny Loafers (EU 42, Burnished Cognac)", quantity: 1 }],
      },
    ];
    STATE.inquiries = [
      {
        id: "demo-inq-1",
        customerName: "Brenda Muthoni",
        customerPhone: "+254733556611",
        preferredDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        preferredTime: "03:00 PM",
        message: "Custom 2-piece linen suit fitting in Ivory Sand",
        status: "NEW",
      },
    ];
    await bootApp({ fullName: "Atelier Demo Manager", email: "concierge@mavaziatelier.co.ke", role: "OWNER" });
    showToast("Demo Atelier Admin loaded — all CRUD actions work locally.");
  };

  async function handleLogout(msg = "") {
    STATE.token = null;
    STATE.user = null;
    STATE.hasSession = false;
    STATE.demoMode = false;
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

  document.getElementById("fa-set-banner-upload")?.addEventListener("change", (ev) => uploadSettingMedia(ev, "banner"));
  document.getElementById("fa-set-logo-upload")?.addEventListener("change", (ev) => uploadSettingMedia(ev, "logo"));

  document.getElementById("fa-settings-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = (document.getElementById("fa-set-name")?.value || "").trim();
    const primaryColor = document.getElementById("fa-set-color")?.value || "#9a3412";
    const existingCfg = STATE.tenant?.settings?.templateConfig || {};
    const nextSettings = {
      ...STATE.tenant?.settings,
      tagline: (document.getElementById("fa-hero-tagline-input")?.value || "").trim(),
      description: (document.getElementById("fa-hero-desc-input")?.value || "").trim(),
      bannerUrl: STATE.settingBannerUrl || "",
      logoUrl: STATE.settingLogoUrl || "",
      primaryColor,
      contactPhone: (document.getElementById("fa-set-phone")?.value || "").trim(),
      contactEmail: (document.getElementById("fa-set-email")?.value || "").trim(),
      physicalAddress: (document.getElementById("fa-set-address")?.value || "").trim(),
      businessHours: { weekdays: (document.getElementById("fa-set-hours")?.value || "").trim() },
      socialLinks: { whatsapp: (document.getElementById("fa-set-whatsapp")?.value || "").trim() },
      templateConfig: {
        ...existingCfg,
        exchangeWindowHours: Math.max(0, parseInt(document.getElementById("fa-set-exchange")?.value || "48", 10) || 48),
        enableCustomTailoring: Boolean(document.getElementById("fa-set-bespoke")?.checked),
      },
    };

    if (STATE.demoMode) {
      if (name.length >= 2) STATE.tenant.name = name;
      STATE.tenant.settings = nextSettings;
      document.getElementById("sidebar-store-name").textContent = STATE.tenant.name;
      document.documentElement.style.setProperty("--fa-admin-primary", primaryColor);
      showToast("Settings saved (demo mode)!");
      renderFocusBanner();
      return;
    }

    const res = await apiFetch("/store/settings", {
      method: "PATCH",
      body: JSON.stringify({
        ...(name.length >= 2 ? { name } : {}),
        settings: nextSettings,
      }),
    });
    if (res.ok) {
      STATE.tenant = res.data?.data || STATE.tenant;
      document.getElementById("sidebar-store-name").textContent = STATE.tenant?.name || name;
      document.documentElement.style.setProperty("--fa-admin-primary", primaryColor);
      showToast("Settings saved & published!");
    } else {
      showToast(apiErrorMessage(res, "Failed to save settings."), true);
    }
  });

  document.getElementById("fa-prod-category")?.addEventListener("change", renderModalSizes);
  document.getElementById("fa-prod-photo-upload")?.addEventListener("change", handleProductPhotoUpload);
  document.getElementById("fa-prod-custom-size")?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      global.addCustomSize();
    }
  });
  document.getElementById("fa-prod-custom-color")?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      global.addCustomColor();
    }
  });

  document.getElementById("fa-product-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("fa-prod-error");
    const saveBtn = document.getElementById("fa-prod-save-btn");
    errEl?.classList.add("hidden");

    const id = document.getElementById("fa-prod-id")?.value || "";
    const category = document.getElementById("fa-prod-category")?.value || "womenswear";
    const title = (document.getElementById("fa-prod-title")?.value || "").trim();
    const basePrice = parseInt(document.getElementById("fa-prod-price")?.value || "0", 10);
    const compareVal = parseInt(document.getElementById("fa-prod-compare")?.value || "0", 10);
    const stockQuantity = Math.max(0, parseInt(document.getElementById("fa-prod-stock")?.value || "0", 10) || 0);

    if (!title || !Number.isFinite(basePrice) || basePrice < 1) {
      if (errEl) {
        errEl.textContent = "Piece title and KES price are required.";
        errEl.classList.remove("hidden");
      }
      return;
    }

    const sizes = STATE.modalSizes.length ? STATE.modalSizes.slice() : ["One Size"];
    const colors = STATE.modalColors.length ? STATE.modalColors.slice() : [{ name: "Charcoal Black", hex: "#1c1917" }];
    const fabric = (document.getElementById("fa-prod-fabric")?.value || "").trim() || "Premium Cotton Blend";
    const style = (document.getElementById("fa-prod-style")?.value || "").trim() || "Contemporary";
    const fitNote = (document.getElementById("fa-prod-fit")?.value || "").trim();
    const careNote = (document.getElementById("fa-prod-care")?.value || "").trim();
    const badge = (document.getElementById("fa-prod-badge")?.value || "").trim();
    const sku = (document.getElementById("fa-prod-sku")?.value || "").trim();
    const status = document.getElementById("fa-prod-status")?.value || "PUBLISHED";
    const description = (document.getElementById("fa-prod-desc")?.value || "").trim();

    if (STATE.demoMode) {
      const demoItem = {
        id: id || `fa-custom-${Date.now()}`,
        slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        sku: sku || `MAV-${Math.floor(100 + Math.random() * 899)}`,
        title,
        description: description || "Tailored boutique piece.",
        category,
        categoryLabel: getData().getCategoryLabel(category),
        price: basePrice,
        basePrice,
        compareAtPrice: compareVal > basePrice ? compareVal : undefined,
        currency: "KES",
        sizes,
        colors,
        fabric,
        style,
        fitNote,
        careNote,
        badge,
        stockQuantity,
        status,
        images: STATE.modalImages.length
          ? STATE.modalImages.slice(0, 5)
          : [getData().buildFashionArtSvg(category, "#9a3412", title, colors[0].hex)],
        media: {
          images: STATE.modalImages.length
            ? STATE.modalImages.slice(0, 5)
            : [getData().buildFashionArtSvg(category, "#9a3412", title, colors[0].hex)],
        },
        createdAt: new Date().toISOString(),
      };
      if (id) {
        global.allProducts = (global.allProducts || []).map((p) => (p.id === id ? demoItem : p));
      } else {
        global.allProducts = [demoItem, ...(global.allProducts || [])];
      }
      closeProductModal();
      showToast(id ? "Piece updated (demo mode)!" : "Piece added (demo mode)!");
      await loadProducts();
      return;
    }

    const payload = {
      title,
      description: description || undefined,
      basePrice,
      ...(compareVal > basePrice ? { compareAtPrice: compareVal } : {}),
      stockQuantity,
      trackInventory: true,
      itemType: "PHYSICAL",
      status,
      images: STATE.modalImages.slice(0, 5),
      attributes: {
        categoryKey: category,
        size: sizes.join(", "),
        sizes,
        color: colors.map((c) => c.name).join(", "),
        colors,
        fabric,
        style,
        ...(fitNote ? { fitNote } : {}),
        ...(careNote ? { careNote } : {}),
        ...(badge ? { badge } : {}),
      },
      metadata: {
        fashion: {
          category,
          fabric,
          style,
          fitNote,
          careNote,
          badge,
          sku,
        },
      },
    };

    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";
    const res = id
      ? await apiFetch(`/items/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(payload) })
      : await apiFetch("/items", { method: "POST", body: JSON.stringify(payload) });
    saveBtn.disabled = false;
    saveBtn.textContent = "Save Fashion Piece";

    if (!res.ok) {
      if (errEl) {
        errEl.textContent = apiErrorMessage(res, "Failed to save piece.");
        errEl.classList.remove("hidden");
      }
      return;
    }

    closeProductModal();
    showToast(id ? "Fashion piece updated!" : "Fashion piece published!");
    await loadProducts();
  });

  document.querySelectorAll("[data-fa-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      STATE.productFilter = btn.dataset.faFilter;
      document.querySelectorAll("[data-fa-filter]").forEach((b) => {
        b.className = `text-xs ${b.dataset.faFilter === STATE.productFilter ? "btn-primary" : "btn-secondary"}`;
      });
      renderProducts();
    });
  });

  document.getElementById("fa-login-form")?.addEventListener("submit", async (e) => {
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
        errEl.textContent = apiErrorMessage(res, "Invalid email or password. Or click Preview Standalone Admin below.");
        errEl.classList.remove("hidden");
      }
      return;
    }
    if (!["OWNER", "ADMIN", "STAFF"].includes(d.user.role)) {
      if (errEl) {
        errEl.textContent = "This account does not have atelier admin access.";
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
    if (urlParams.get("demo") === "1" || urlParams.get("preview") === "1") {
      await global.enterDemoMode();
      return;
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
