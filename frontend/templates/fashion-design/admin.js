(function (global) {
  "use strict";

  const STATE = {
    initialized: false,
    inquiries: [],
    productFilter: "ALL",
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

  const PAGE_TEXT = {
    dashboard: {
      title: "Atelier Overview",
      subtitle: "Track garments, footwear, stock alerts, customer orders & bespoke fittings",
    },
    products: {
      title: "Garments & Footwear",
      subtitle: "Manage womenswear, menswear, footwear, streetwear & bespoke pieces",
    },
    categories: {
      title: "Collections & Sizing",
      subtitle: "Organise fashion collections, apparel/EU shoe sizes and fabrics",
    },
    orders: {
      title: "Orders & Fittings",
      subtitle: "Process Nairobi & upcountry orders and bespoke fitting requests",
    },
  };

  function classifyFashionItem(item) {
    if (global.Store254FashionData?.inferFashionCategory) {
      return global.Store254FashionData.inferFashionCategory(item, item?.categoryName || "");
    }
    const text = `${item?.title || ""} ${item?.categoryName || ""}`.toLowerCase();
    if (/sneaker|loafer|mule|sandal|shoe|heel/.test(text)) return "footwear";
    if (/hoodie|streetwear|denim/.test(text)) return "streetwear";
    if (/bag|tote|belt|wallet/.test(text)) return "accessories";
    if (/suit|tailor|bespoke/.test(text)) return "custom-tailoring";
    if (/shirt|chino|men/.test(text)) return "menswear";
    return "womenswear";
  }

  function openScopedFashionCreator(category = "womenswear") {
    if (typeof global.openAddProductModal === "function") {
      global.openAddProductModal();
      setTimeout(() => {
        const titleEl = document.getElementById("product-modal-title");
        const titleInput = document.getElementById("product-title");
        if (titleEl) {
          titleEl.textContent =
            category === "footwear"
              ? "Add Footwear / Shoes"
              : category === "custom-tailoring"
                ? "Add Bespoke Piece"
                : "Add Fashion Garment";
        }
        if (titleInput && !titleInput.value) {
          titleInput.placeholder =
            category === "footwear"
              ? "e.g. Mara Minimalist Full-Grain Sneakers"
              : "e.g. Swahili Sunset Kitenge Maxi Wrap Dress";
        }
      }, 40);
    }
  }

  function applyWorkspaceBranding(tenant) {
    STATE.tenant = tenant || STATE.tenant;
    const primary = tenant?.settings?.primaryColor || "#9a3412";
    document.documentElement.style.setProperty("--fa-admin-primary", primary);

    const navReplacements = [
      ["#nav-dashboard", "layout-dashboard", "Atelier Overview"],
      ["#nav-products", "shirt", "Garments & Shoes"],
      ["#nav-categories", "ruler", "Collections & Sizing"],
    ];
    for (const [sel, icon, label] of navReplacements) {
      const el = document.querySelector(sel);
      if (el) el.innerHTML = `<i data-lucide="${icon}" class="w-4 h-4"></i> ${esc(label)}`;
    }

    const headerAdd = document.getElementById("header-add-product");
    if (headerAdd && (!global.currentPage || global.currentPage === "dashboard" || global.currentPage === "products")) {
      headerAdd.innerHTML = '<i data-lucide="plus" class="w-4 h-4"></i><span>Add Fashion Piece</span>';
    }

    const prodSearch = document.getElementById("product-search");
    if (prodSearch) prodSearch.placeholder = "Search dresses, shirts, sneakers, fabric or size...";

    const filterChips = document.getElementById("product-filter-chips");
    if (filterChips) {
      filterChips.innerHTML = `
        <button type="button" data-fa-admin-filter="ALL" class="btn-primary text-xs">All Pieces</button>
        <button type="button" data-fa-admin-filter="womenswear" class="btn-secondary text-xs">Womenswear</button>
        <button type="button" data-fa-admin-filter="menswear" class="btn-secondary text-xs">Menswear</button>
        <button type="button" data-fa-admin-filter="footwear" class="btn-secondary text-xs">Footwear</button>
        <button type="button" data-fa-admin-filter="streetwear" class="btn-secondary text-xs">Streetwear</button>
        <button type="button" data-fa-admin-filter="accessories" class="btn-secondary text-xs">Accessories</button>
        <button type="button" data-fa-admin-filter="LOW_STOCK" class="btn-secondary text-xs">Low Stock</button>
      `;
      filterChips.querySelectorAll("[data-fa-admin-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          STATE.productFilter = btn.dataset.faAdminFilter;
          filterChips.querySelectorAll("[data-fa-admin-filter]").forEach((b) => {
            b.className = `text-xs ${b.dataset.faAdminFilter === STATE.productFilter ? "btn-primary" : "btn-secondary"}`;
          });
          if (typeof global.filterProducts === "function") global.filterProducts();
        });
      });
    }
  }

  function renderProductsTableOverride(products) {
    const tbody = document.getElementById("products-table-body");
    if (!tbody) return false;

    let list = Array.isArray(products) ? products.slice() : [];
    if (STATE.productFilter === "LOW_STOCK") {
      list = list.filter((p) => Number(p.stockQuantity ?? 0) < 5);
    } else if (STATE.productFilter !== "ALL") {
      list = list.filter((p) => classifyFashionItem(p) === STATE.productFilter);
    }

    if (typeof global.updateProductCountBadge === "function") {
      global.updateProductCountBadge(list.length);
    }

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="px-5 py-10 text-center text-slate-400">No fashion pieces match this filter.</td></tr>';
      return true;
    }

    tbody.innerHTML = list
      .map((p) => {
        const cat = classifyFashionItem(p);
        const catLabel = global.Store254FashionData?.getCategoryLabel
          ? global.Store254FashionData.getCategoryLabel(cat)
          : cat;
        const attrs = p.attributes || {};
        const sizes = Array.isArray(attrs.sizes) ? attrs.sizes.join(", ") : attrs.size || "S, M, L";
        const pillCls = cat === "custom-tailoring" ? "is-bespoke" : `is-${cat}`;

        return `
          <tr class="hover:bg-slate-50 transition-colors cursor-pointer" onclick="openEditProductModal(${esc(JSON.stringify(p.id))})">
            <td class="px-5 py-3">
              <div class="flex items-center gap-3">
                ${
                  p.images?.[0]
                    ? `<img src="${esc(p.images[0])}" class="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0" />`
                    : '<div class="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0"><i data-lucide="shirt" class="w-4 h-4"></i></div>'
                }
                <div class="min-w-0">
                  <p class="font-bold text-slate-900 text-sm">${esc(p.title)}</p>
                  <span class="text-[11px] text-slate-500">${esc(attrs.fabric || attrs.material || "Boutique Blend")}</span>
                </div>
              </div>
            </td>
            <td class="px-5 py-3"><span class="fa-admin-pill ${pillCls}">${esc(catLabel)}</span></td>
            <td class="px-5 py-3 text-sm font-bold text-slate-900">${formatKes(p.basePrice)}</td>
            <td class="px-5 py-3 text-xs text-slate-600">${esc(sizes)}</td>
            <td class="px-5 py-3 text-xs font-bold">${Number(p.stockQuantity ?? 0)} in stock</td>
            <td class="px-5 py-3 text-right" onclick="event.stopPropagation()">
              <div class="inline-flex items-center gap-1.5">
                <button type="button" onclick="openEditProductModal(${esc(JSON.stringify(p.id))})" class="text-xs text-slate-600 hover:text-amber-800 px-2 py-1 rounded-lg hover:bg-amber-50">Edit</button>
                <button type="button" onclick="deleteProduct(${esc(JSON.stringify(p.id))}, ${esc(JSON.stringify(p.title))})" class="text-xs text-slate-500 hover:text-red-600 px-2 py-1 rounded-lg hover:bg-red-50">Delete</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    if (global.lucide?.createIcons) global.lucide.createIcons();
    return true;
  }

  function syncProductModalUI(isEdit) {
    const titleEl = document.getElementById("product-modal-title");
    if (titleEl) titleEl.textContent = isEdit ? "Edit Fashion Piece" : "Add Fashion Piece";
    const titleInput = document.getElementById("product-title");
    if (titleInput && !titleInput.placeholder) {
      titleInput.placeholder = "e.g. Swahili Sunset Kitenge Maxi Wrap Dress";
    }
    const attrHeading = document.getElementById("product-attributes-heading");
    if (attrHeading) attrHeading.textContent = "Sizing, Colors & Fabric Details";
  }

  async function refreshDashboard() {
    const inqRes = await global.apiFetch("/store/inquiries");
    STATE.inquiries = inqRes.ok && Array.isArray(inqRes.data?.data) ? inqRes.data.data : [];
    if (global.lucide?.createIcons) global.lucide.createIcons();
  }

  async function init(tenant) {
    STATE.tenant = tenant;
    STATE.initialized = true;
    applyWorkspaceBranding(tenant);
    await refreshDashboard();
  }

  global.Store254FashionAdmin = {
    PAGE_TEXT,
    init,
    refreshDashboard,
    renderProductsTableOverride,
    syncProductModalUI,
    openCreator: openScopedFashionCreator,
    classifyFashionItem,
  };
})(typeof window !== "undefined" ? window : globalThis);
