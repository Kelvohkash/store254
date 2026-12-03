(function (global) {
  "use strict";

  const isLocalDev =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname.endsWith(".localhost");
  const API = `${isLocalDev ? "http://localhost:8787" : ""}/api`;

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

  let adminAccessToken = null;
  let currentAdminUser = null;
  let hasSession = false;
  let tenantInfo = null;
  let inquiries = [];
  global.allProducts = [];
  global.currentPage = "dashboard";

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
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
    if (adminAccessToken && path !== "/auth/login") {
      headers.Authorization = `Bearer ${adminAccessToken}`;
    }
    try {
      const r = await fetch(API + path, {
        cache: "no-store",
        ...opts,
        headers,
        credentials: "include",
      });
      const data = await r.json().catch(() => ({}));
      if (r.status === 401 && hasSession && path !== "/auth/login" && path !== "/auth/logout") {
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
    if (el) el.textContent = `${count} unit${count === 1 ? "" : "s"}`;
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

  const PAGE_META = {
    dashboard: ["Rentals Overview", "Monitor vacant units, residential & commercial stock, and viewing leads"],
    products: ["Rental Units", "Residential (Single Rooms, Bedsitters, 1BR-4BR+, Maisonettes) & Commercial spaces"],
    categories: ["Auto Categories", "Rentals automatically sort into Residential & Commercial unit categories"],
    orders: ["Viewing Leads", "Respond to tenant viewing requests via Call or WhatsApp"],
  };

  function showPage(name) {
    const target = PAGE_META[name] ? name : "dashboard";
    global.currentPage = target;
    toggleAdminSidebar(false);
    ["dashboard", "products", "categories", "orders"].forEach((p) => {
      document.getElementById(`page-${p}`)?.classList.toggle("hidden", p !== target);
      document.getElementById(`nav-${p}`)?.classList.toggle("active", p === target);
      document.getElementById(`mobile-nav-${p}`)?.classList.toggle("active", p === target);
    });
    const [title, sub] = PAGE_META[target];
    const tEl = document.getElementById("page-title");
    const sEl = document.getElementById("page-subtitle");
    if (tEl) tEl.textContent = title;
    if (sEl) sEl.textContent = sub;

    if (target === "products") renderRentalsWorkspaceHost();
    if (target === "categories") loadAutoCategoriesView();
    if (target === "orders" || target === "dashboard") renderLeads();
  }
  global.showPage = showPage;

  function renderRentalsWorkspaceHost() {
    const hostEl = document.getElementById("rentals-dedicated-workspace");
    if (hostEl && global.Store254RentalsAdmin?.renderRentalsWorkspace) {
      global.Store254RentalsAdmin.renderRentalsWorkspace(hostEl, global.allProducts);
    }
  }
  global.filterProducts = renderRentalsWorkspaceHost;

  async function loadProducts() {
    const res = await apiFetch("/items?limit=200&includeAll=true");
    global.allProducts = res.ok ? res.data?.data?.items || res.data?.data || [] : [];
    updateStatsAndLeads();
    renderRentalsWorkspaceHost();
  }
  global.loadProducts = loadProducts;

  global.deleteProduct = async (id, title) => {
    if (!confirm(`Delete rental unit "${title}"?`)) return;
    const res = await apiFetch(`/items/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      showToast("Rental unit deleted.");
      await loadProducts();
    } else {
      showToast(apiErrorMessage(res, "Could not delete listing."), true);
    }
  };

  async function loadAutoCategoriesView() {
    const res = await apiFetch("/categories");
    const cats = res.ok ? res.data?.data || [] : [];
    const listEl = document.getElementById("rentals-auto-cat-list");
    if (!listEl) return;
    listEl.innerHTML = cats.length
      ? cats
          .map(
            (c) => `
              <div class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                <div class="text-xs font-black text-slate-900">${esc(c.name)}</div>
                <div class="text-[11px] text-slate-500">/${esc(c.slug)}</div>
              </div>
            `
          )
          .join("")
      : '<p class="text-xs text-slate-400">Publish your first unit or click Sync Rentals Backend above to auto-provision categories.</p>';
  }

  global.saveRentalsFocusTune = async () => {
    const primaryRentalTypes = Array.from(
      document.querySelectorAll('input[name="rental-tune-primary"]:checked')
    ).map((el) => el.value);
    if (!primaryRentalTypes.length) {
      showToast("Select at least one Rental Focus.", true);
      return;
    }
    const res = await apiFetch("/store/settings/rentals-tune", {
      method: "POST",
      body: JSON.stringify({ primaryRentalTypes }),
    });
    if (res.ok) {
      showToast("Rentals backend & auto-categories synced!");
      await loadAutoCategoriesView();
    } else {
      showToast(apiErrorMessage(res, "Could not sync Rentals focus."), true);
    }
  };

  function updateStatsAndLeads() {
    const data = global.Store254RentalsData;
    const rentals = (global.allProducts || []).filter((i) => (data?.isStoreItemRental ? data.isStoreItemRental(i) : true));
    const vacant = rentals.filter((i) => {
      const st = i?.metadata?.rental?.availabilityStatus || "vacant-now";
      return st === "vacant-now" || st === "units-remaining";
    }).length;
    const resCount = rentals.filter((i) => (i?.metadata?.rental?.primaryType || "residential") === "residential").length;
    const commCount = rentals.filter((i) => i?.metadata?.rental?.primaryType === "commercial").length;

    const setStat = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };
    setStat("stat-products", rentals.length);
    setStat("stat-orders", inquiries.length);
    setStat("stat-pending", vacant);
    setStat("stat-revenue", `${resCount} Res · ${commCount} Comm`);

    const pendingLeads = inquiries.filter((i) => i.status === "NEW" || i.status === "SCHEDULED").length;
    const badge = document.getElementById("sidebar-pending-badge");
    if (badge) {
      badge.textContent = String(pendingLeads);
      badge.classList.toggle("hidden", pendingLeads <= 0);
    }
    renderLeads();
  }

  function renderLeadCard(inq) {
    let digits = String(inq.customerPhone || "").replace(/\D/g, "");
    if (digits.startsWith("0") && digits.length === 10) digits = `254${digits.slice(1)}`;
    const waHref = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(
          `Hi ${inq.customerName}, following up from ${tenantInfo?.name || "our rentals office"} regarding your viewing request.`
        )}`
      : "";
    return `
      <div class="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <strong class="text-sm text-slate-900">${esc(inq.customerName)}</strong>
            <span class="rental-badge primary-res">${esc(String(inq.inquiryType || "SITE_VISIT").replace(/_/g, " "))}</span>
            <span class="text-xs text-slate-500">${esc(inq.customerPhone)}</span>
          </div>
          <div class="text-xs text-slate-600 mt-1">
            ${inq.itemTitle ? `<strong>Unit:</strong> ${esc(inq.itemTitle)} · ` : ""}
            ${inq.preferredDate ? `<strong>Visit:</strong> ${esc(inq.preferredDate)} ${esc(inq.preferredTime || "")}` : ""}
            ${inq.preferredLocation ? ` · <strong>Area:</strong> ${esc(inq.preferredLocation)}` : ""}
          </div>
        </div>
        <div class="flex items-center gap-2">
          <a href="tel:${esc(inq.customerPhone)}" class="btn-secondary text-xs">Call</a>
          ${waHref ? `<a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="btn-secondary text-xs" style="color:#047857">WhatsApp</a>` : ""}
          <select onchange="updateInquiryStatus(${JSON.stringify(inq.id)}, this.value)" class="input text-xs py-1 w-auto">
            ${["NEW", "CONTACTED", "SCHEDULED", "COMPLETED", "CLOSED"]
              .map((st) => `<option value="${st}" ${inq.status === st ? "selected" : ""}>${st}</option>`)
              .join("")}
          </select>
        </div>
      </div>
    `;
  }

  function renderLeads() {
    const recentEl = document.getElementById("dashboard-recent-inquiries");
    const fullEl = document.getElementById("rentals-leads-list");
    const emptyHtml =
      '<div class="text-center py-6 text-xs text-slate-400">No viewing requests or tenant inquiries yet. Requests submitted on your Rentals site appear here automatically.</div>';
    if (recentEl) {
      recentEl.innerHTML = inquiries.length ? inquiries.slice(0, 5).map(renderLeadCard).join("") : emptyHtml;
    }
    if (fullEl) {
      fullEl.innerHTML = inquiries.length ? inquiries.map(renderLeadCard).join("") : emptyHtml;
    }
  }

  global.updateInquiryStatus = async (id, status) => {
    const res = await apiFetch(`/store/inquiries/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const target = inquiries.find((i) => i.id === id);
      if (target) target.status = status;
      showToast("Viewing status updated!");
      updateStatsAndLeads();
    }
  };

  async function bootApp(user) {
    currentAdminUser = user;
    hasSession = true;
    document.getElementById("login-screen")?.classList.add("hidden");
    document.getElementById("app-shell")?.classList.remove("hidden");

    const nameEl = document.getElementById("sidebar-user-name");
    const roleEl = document.getElementById("sidebar-user-role");
    if (nameEl) nameEl.textContent = user.fullName || user.email || "Owner";
    if (roleEl) roleEl.textContent = user.role || "OWNER";

    const [storeRes, inqRes] = await Promise.all([apiFetch("/store"), apiFetch("/store/inquiries")]);
    if (storeRes.ok && storeRes.data?.data) {
      tenantInfo = storeRes.data.data;
      const sName = document.getElementById("sidebar-store-name");
      if (sName) sName.textContent = tenantInfo.name || "Rentals Portal";
      document.documentElement.style.setProperty(
        "--re-admin-primary",
        tenantInfo.settings?.primaryColor || "#0d9488"
      );
      const focusTypes = tenantInfo.settings?.templateConfig?.primaryRentalTypes;
      if (Array.isArray(focusTypes)) {
        document.querySelectorAll('input[name="rental-tune-primary"]').forEach((cb) => {
          cb.checked = focusTypes.includes(cb.value);
        });
      }
    }
    inquiries = inqRes.ok && Array.isArray(inqRes.data?.data) ? inqRes.data.data : [];
    await loadProducts();
    await loadAutoCategoriesView();
    if (global.lucide?.createIcons) global.lucide.createIcons();
  }

  async function handleLogout(msg = "") {
    adminAccessToken = null;
    currentAdminUser = null;
    hasSession = false;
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

  document.getElementById("rental-login-form")?.addEventListener("submit", async (e) => {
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
        errEl.textContent = "This account does not have Rentals admin access.";
        errEl.classList.remove("hidden");
      }
      return;
    }
    adminAccessToken = d.accessToken;
    await bootApp(d.user);
  });

  window.addEventListener("DOMContentLoaded", async () => {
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
