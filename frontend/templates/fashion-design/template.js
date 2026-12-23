(function (global) {
  "use strict";

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatKes(amount) {
    const num = Number(amount || 0);
    if (!Number.isFinite(num) || num <= 0) return "KES 0";
    return `KES ${num.toLocaleString("en-KE")}`;
  }

  function buildWhatsappUrl(rawPhoneOrUrl, messageText) {
    const raw = String(rawPhoneOrUrl || "").trim();
    if (!raw) return "";
    let base = "";
    if (/^https?:\/\//i.test(raw)) {
      base = raw;
    } else {
      let digits = raw.replace(/\D/g, "");
      if (digits.startsWith("0") && digits.length === 10) {
        digits = `254${digits.slice(1)}`;
      }
      if (!digits) return "";
      base = `https://wa.me/${digits}`;
    }
    try {
      const u = new URL(base);
      if (messageText) u.searchParams.set("text", messageText);
      return u.href;
    } catch {
      return "";
    }
  }

  function updateSeoAndJsonLd(store, product) {
    if (typeof document === "undefined") return;
    const title = product
      ? `${product.title} (${formatKes(product.price)}) | ${store.name}`
      : `${store.name} — ${store.tagline}`;
    const desc = product
      ? `${product.title} — ${product.fabric || ""} ${product.description || ""}`.trim().slice(0, 160)
      : store.description || store.tagline;
    const img = product?.media?.images?.[0] || store.heroBannerUrl || store.logoUrl || "";

    document.title = title;
    const setMeta = (attr, key, val) => {
      if (!val) return;
      let el = document.querySelector(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute("content", val);
    };
    setMeta("property", "og:title", title);
    setMeta("property", "og:description", desc);
    if (img && !img.startsWith("data:")) setMeta("property", "og:image", img);

    const ldId = "fa-template-jsonld";
    let ldScript = document.getElementById(ldId);
    if (!ldScript) {
      ldScript = document.createElement("script");
      ldScript.id = ldId;
      ldScript.type = "application/ld+json";
      document.head.appendChild(ldScript);
    }
    const payload = product
      ? {
          "@context": "https://schema.org",
          "@type": "Product",
          name: product.title,
          sku: product.sku || product.id,
          description: product.description,
          category: product.categoryLabel || product.category,
          material: product.fabric || undefined,
          offers: {
            "@type": "Offer",
            price: product.price,
            priceCurrency: "KES",
            availability:
              Number(product.stockQuantity ?? 1) > 0
                ? "https://schema.org/InStock"
                : "https://schema.org/OutOfStock",
          },
        }
      : {
          "@context": "https://schema.org",
          "@type": "ClothingStore",
          name: store.name,
          description: store.description || store.tagline,
          telephone: store.contact?.phone || undefined,
          email: store.contact?.email || undefined,
        };
    ldScript.textContent = JSON.stringify(payload);
  }

  /**
   * Store254 Editorial Fashion, Footwear & Atelier Storefront Renderer.
   */
  class Store254FashionApp {
    constructor(options) {
      this.mountEl = options.mountEl;
      const data = global.Store254FashionData || {};
      this.store = options.store || data.DEMO_STORE_CONFIG;
      this.products = Array.isArray(options.products)
        ? options.products
        : (data.DEMO_FASHION_ITEMS || []).slice();
      this.isPreview = Boolean(options.isPreview);
      this.onColorChange = options.onColorChange || null;
      this.apiSubmitOrder = options.apiSubmitOrder || null;
      this.apiSubmitInquiry = options.apiSubmitInquiry || null;

      this.storageKey = `s254_fashion_bag_${this.store?.id || "demo"}`;
      const initialBag = this.loadSavedBag();
      const zones = this.getDeliveryZones();

      this.state = {
        category: "all",
        searchQuery: "",
        sizeFilter: "",
        colorFilter: "",
        fabricFilter: "",
        styleFilter: "",
        sort: "featured",
        activeProductId: null,
        galleryIndex: 0,
        detailSize: "",
        detailColor: "",
        detailQty: 1,
        bag: initialBag,
        bagOpen: false,
        checkoutZoneId: zones[0]?.id || "nairobi-cbd",
        paymentMethod: "CASH_ON_DELIVERY",
        orderFeedback: null,
        bespokeOpen: false,
      };

      this._onKeyDown = null;
    }

    getData() {
      return global.Store254FashionData || {
        CATEGORY_OPTIONS: [],
        DELIVERY_ZONES: [],
      };
    }

    getDeliveryZones() {
      const zones = this.store?.deliveryZones || this.getData().DELIVERY_ZONES || [];
      return zones.length
        ? zones
        : [
            {
              id: "nairobi-cbd",
              label: "Nairobi CBD / Westlands / Kilimani (Same-Day Boda)",
              feeKes: 250,
              eta: "2–4 hrs",
            },
          ];
    }

    loadSavedBag() {
      if (this.isPreview || typeof window === "undefined" || !window.localStorage) return [];
      try {
        const raw = window.localStorage.getItem(this.storageKey);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }

    saveBag() {
      if (this.isPreview || typeof window === "undefined" || !window.localStorage) return;
      try {
        window.localStorage.setItem(this.storageKey, JSON.stringify(this.state.bag));
      } catch {
        // Ignore storage quota errors
      }
    }

    getBagCount() {
      return this.state.bag.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
    }

    getBagSubtotal() {
      return this.state.bag.reduce(
        (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1),
        0
      );
    }

    getActiveCategories() {
      const data = this.getData();
      const opts = data.CATEGORY_OPTIONS || [];
      const configured = this.store?.templateConfig?.categories;
      const present = new Set(this.products.map((p) => p.category));
      const allowed = Array.isArray(configured) && configured.length
        ? opts.filter((c) => configured.includes(c.value) || present.has(c.value))
        : opts;
      return allowed.length ? allowed : opts;
    }

    getFilteredProducts() {
      const s = this.state;
      const q = String(s.searchQuery || "").trim().toLowerCase();

      const filtered = this.products.filter((item) => {
        if (s.category && s.category !== "all" && item.category !== s.category) return false;
        if (s.sizeFilter) {
          const sizes = (item.sizes || []).map((sz) => String(sz).toLowerCase());
          if (!sizes.includes(s.sizeFilter.toLowerCase())) return false;
        }
        if (s.colorFilter) {
          const colors = (item.colors || []).map((c) => String(c.name || "").toLowerCase());
          if (!colors.includes(s.colorFilter.toLowerCase())) return false;
        }
        if (s.fabricFilter && String(item.fabric || "").toLowerCase() !== s.fabricFilter.toLowerCase()) {
          return false;
        }
        if (s.styleFilter && String(item.style || "").toLowerCase() !== s.styleFilter.toLowerCase()) {
          return false;
        }
        if (q) {
          const hay = [
            item.title,
            item.description,
            item.categoryLabel,
            item.fabric,
            item.style,
            item.sku,
            ...(item.sizes || []),
            ...(item.colors || []).map((c) => c.name),
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      return filtered.sort((a, b) => {
        if (s.sort === "price_asc") return Number(a.price || 0) - Number(b.price || 0);
        if (s.sort === "price_desc") return Number(b.price || 0) - Number(a.price || 0);
        if (s.sort === "newest") return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
        const badgeRank = (p) => (p.badge ? 0 : 1);
        return badgeRank(a) - badgeRank(b);
      });
    }

    render() {
      if (!this.mountEl) return;
      if (global.Store254RealEstateTheme) {
        global.Store254RealEstateTheme.applyBrandTheme(
          this.store.theme?.primary || "#9a3412",
          this.mountEl
        );
      }

      const categories = this.getActiveCategories();
      if (this.state.category !== "all" && !categories.some((c) => c.value === this.state.category)) {
        this.state.category = "all";
      }

      const filtered = this.getFilteredProducts();
      const bagCount = this.getBagCount();
      const waGeneral = buildWhatsappUrl(
        this.store.contact?.whatsapp || this.store.contact?.phone,
        `Habari ${this.store.name}, I'm browsing your collection and would love help with sizing or ordering.`
      );
      const telHref = this.store.contact?.phone ? `tel:${this.store.contact.phone}` : "";

      this.mountEl.className = "fa-root";
      this.mountEl.innerHTML = `
        ${this.renderPromoStripHtml()}
        ${this.renderHeaderHtml(categories, bagCount, waGeneral)}
        ${this.renderHeroHtml(waGeneral)}
        ${this.renderTrustBarHtml()}
        ${this.renderCatalogSectionHtml(categories, filtered)}
        ${this.store.templateConfig?.enableCustomTailoring !== false ? this.renderAtelierBannerHtml(waGeneral) : ""}
        ${this.renderFooterHtml(categories)}
        ${this.renderMobileBarHtml(bagCount, waGeneral, telHref)}
        ${this.renderOverlaysShell()}
      `;

      if (this.state.activeProductId) {
        const activeItem = this.products.find((p) => p.id === this.state.activeProductId);
        if (activeItem) {
          this.renderDetailModalContent(activeItem);
          this.mountEl.querySelector("#fa-detail-modal")?.classList.remove("hidden");
        } else {
          this.state.activeProductId = null;
        }
      }

      if (this.state.bagOpen) {
        this.renderBagDrawerContent();
        this.mountEl.querySelector("#fa-bag-drawer")?.classList.remove("hidden");
      }

      if (this.state.bespokeOpen) {
        this.renderBespokeModalContent();
        this.mountEl.querySelector("#fa-bespoke-modal")?.classList.remove("hidden");
      }

      this.bindEvents();
      updateSeoAndJsonLd(this.store, null);
    }

    renderPromoStripHtml() {
      const hours = Number(this.store.templateConfig?.exchangeWindowHours || 48);
      return `
        <div class="fa-promo-strip">
          Same-Day Nairobi Boda Delivery &middot; ${hours}-Hour Size Exchange &middot; M-Pesa &amp; Cash on Delivery
        </div>
      `;
    }

    renderHeaderHtml(categories, bagCount, waGeneral) {
      const initial = esc((this.store.name || "M").slice(0, 1).toUpperCase());
      const monogram = this.store.logoUrl
        ? `<img src="${esc(this.store.logoUrl)}" alt="${esc(this.store.name)}" />`
        : initial;

      return `
        <header class="fa-header">
          <div class="fa-container fa-header-inner">
            <a href="#fa-top" class="fa-brand">
              <span class="fa-monogram">${monogram}</span>
              <span style="min-width:0">
                <span class="fa-brand-title">${esc(this.store.name)}</span>
                <span class="fa-brand-sub">${esc(this.store.contact?.address || "Nairobi Fashion Atelier")}</span>
              </span>
            </a>

            <nav class="fa-header-nav" aria-label="Fashion categories">
              <button type="button" class="fa-nav-pill ${this.state.category === "all" ? "is-active" : ""}" data-fa-cat="all">All</button>
              ${categories
                .slice(0, 5)
                .map(
                  (c) =>
                    `<button type="button" class="fa-nav-pill ${this.state.category === c.value ? "is-active" : ""}" data-fa-cat="${esc(c.value)}">${esc(c.short || c.label)}</button>`
                )
                .join("")}
            </nav>

            <div class="fa-header-actions">
              ${
                waGeneral
                  ? `<a href="${esc(waGeneral)}" target="_blank" rel="noopener noreferrer" class="fa-btn-wa" style="padding:0.48rem 0.78rem">WhatsApp</a>`
                  : ""
              }
              <button type="button" id="fa-open-bag-btn" class="fa-btn-dark">
                <span>Bag</span>
                <span class="fa-tabular" style="background:var(--brand-primary);color:#fff;padding:0.08rem 0.42rem;border-radius:9999px;font-size:0.72rem">${bagCount}</span>
              </button>
            </div>
          </div>
        </header>
      `;
    }

    renderHeroHtml(waGeneral) {
      const bgStyle = this.store.heroBannerUrl
        ? `style="background-image:url('${esc(this.store.heroBannerUrl)}')"`
        : "";
      const featured = this.products[0] || null;
      const featuredImg = featured?.media?.images?.[0] || "";

      return `
        <section id="fa-top" class="fa-hero">
          <div class="fa-hero-bg" ${bgStyle}></div>
          <div class="fa-container fa-hero-inner">
            <div>
              <span class="fa-kicker">Nairobi Lookbook &amp; Craft Studio</span>
              <h1 class="fa-hero-title">${esc(this.store.tagline)}</h1>
              <p class="fa-hero-sub">${esc(this.store.description || "")}</p>
              <div style="display:flex;flex-wrap:wrap;gap:0.65rem;margin-top:1.35rem">
                <a href="#fa-catalog" class="fa-btn-primary">Shop New Drops</a>
                ${
                  this.store.templateConfig?.enableCustomTailoring !== false
                    ? `<button type="button" class="fa-btn-outline" data-fa-open-bespoke="1" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.35)">Book Custom Fitting</button>`
                    : waGeneral
                      ? `<a href="${esc(waGeneral)}" target="_blank" rel="noopener noreferrer" class="fa-btn-outline" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.35)">Chat Stylist</a>`
                      : ""
                }
              </div>
            </div>

            ${
              featured
                ? `
                  <div class="fa-hero-card">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;margin-bottom:0.65rem">
                      <span class="fa-tag is-brand">${esc(featured.badge || "Featured Piece")}</span>
                      <span style="font-size:0.72rem;font-weight:700;color:var(--fa-muted)">${esc(featured.categoryLabel || "")}</span>
                    </div>
                    <div style="display:grid;grid-template-columns:92px 1fr;gap:0.85rem;align-items:center">
                      <div style="aspect-ratio:4/5;border-radius:0.45rem;overflow:hidden;background:#1c1917;cursor:pointer" data-fa-open-detail="${esc(featured.id)}">
                        ${featuredImg ? `<img src="${esc(featuredImg)}" alt="${esc(featured.title)}" style="width:100%;height:100%;object-fit:cover" />` : ""}
                      </div>
                      <div style="min-width:0">
                        <h2 style="margin:0;font-family:var(--fa-editorial-font);font-size:1.05rem;line-height:1.25;cursor:pointer" data-fa-open-detail="${esc(featured.id)}">${esc(featured.title)}</h2>
                        <p style="margin:0.25rem 0 0.45rem;font-size:0.76rem;color:var(--fa-muted)">${esc(featured.fabric)} &middot; ${esc((featured.sizes || []).slice(0, 4).join(", "))}</p>
                        <div class="fa-price-row" style="margin-bottom:0.65rem">
                          <span class="fa-price fa-tabular">${esc(formatKes(featured.price))}</span>
                          ${featured.compareAtPrice > featured.price ? `<span class="fa-compare fa-tabular">${esc(formatKes(featured.compareAtPrice))}</span>` : ""}
                        </div>
                        <button type="button" class="fa-btn-dark" style="width:100%;padding:0.45rem 0.75rem;font-size:0.74rem" data-fa-open-detail="${esc(featured.id)}">Select Size &amp; Order</button>
                      </div>
                    </div>
                  </div>
                `
                : ""
            }
          </div>
        </section>
      `;
    }

    renderTrustBarHtml() {
      const hours = Number(this.store.templateConfig?.exchangeWindowHours || 48);
      const signals = [
        "Same-Day Nairobi Boda Dispatch",
        `${hours}-Hour Free Size Exchange`,
        "Authentic Fabrics & Kenyan Leather",
        "M-Pesa STK & Pay on Delivery",
      ];
      return `
        <section class="fa-trust-bar" aria-label="Atelier service guarantees">
          <div class="fa-container fa-trust-grid">
            ${signals.map((sig) => `<div>&#10003; ${esc(sig)}</div>`).join("")}
          </div>
        </section>
      `;
    }

    renderCatalogSectionHtml(categories, filtered) {
      const allSizes = Array.from(
        new Set(this.products.flatMap((p) => p.sizes || []).filter(Boolean))
      );
      const allColors = Array.from(
        new Set(this.products.flatMap((p) => (p.colors || []).map((c) => c.name)).filter(Boolean))
      );
      const allFabrics = Array.from(
        new Set(this.products.map((p) => p.fabric).filter(Boolean))
      );
      const allStyles = Array.from(
        new Set(this.products.map((p) => p.style).filter(Boolean))
      );

      return `
        <section id="fa-catalog" class="fa-container" style="padding-top:1.75rem;padding-bottom:1.5rem">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:0.75rem;margin-bottom:1rem">
            <div>
              <h2 style="margin:0;font-family:var(--fa-editorial-font);font-size:clamp(1.45rem,2.6vw,2rem)">Curated Lookbook &amp; Shop</h2>
              <p class="fa-tabular" style="margin:0.2rem 0 0;font-size:0.84rem;color:var(--fa-muted)">Showing ${filtered.length} piece${filtered.length === 1 ? "" : "s"} in KES</p>
            </div>
            <button type="button" class="fa-btn-outline" id="fa-view-bag-inline">Shopping Bag (${this.getBagCount()})</button>
          </div>

          <div class="fa-filter-bar">
            <div class="fa-cat-tabs" role="tablist" aria-label="Filter by category">
              <button type="button" class="fa-cat-tab ${this.state.category === "all" ? "is-active" : ""}" data-fa-cat="all">All Pieces</button>
              ${categories
                .map(
                  (c) =>
                    `<button type="button" class="fa-cat-tab ${this.state.category === c.value ? "is-active" : ""}" data-fa-cat="${esc(c.value)}">${esc(c.label)}</button>`
                )
                .join("")}
            </div>

            <div class="fa-filter-controls">
              <div class="fa-field">
                <label for="fa-search-input">Search</label>
                <input id="fa-search-input" type="search" class="fa-input" placeholder="Kitenge, linen, loafers, EU 42..." value="${esc(this.state.searchQuery)}" />
              </div>
              <div class="fa-field">
                <label for="fa-size-select">Size</label>
                <select id="fa-size-select" class="fa-select">
                  <option value="">All Sizes</option>
                  ${allSizes.map((sz) => `<option value="${esc(sz)}" ${this.state.sizeFilter === sz ? "selected" : ""}>${esc(sz)}</option>`).join("")}
                </select>
              </div>
              <div class="fa-field">
                <label for="fa-color-select">Color</label>
                <select id="fa-color-select" class="fa-select">
                  <option value="">All Colors</option>
                  ${allColors.map((cl) => `<option value="${esc(cl)}" ${this.state.colorFilter === cl ? "selected" : ""}>${esc(cl)}</option>`).join("")}
                </select>
              </div>
              <div class="fa-field">
                <label for="fa-fabric-select">Fabric / Material</label>
                <select id="fa-fabric-select" class="fa-select">
                  <option value="">All Fabrics</option>
                  ${allFabrics.map((fb) => `<option value="${esc(fb)}" ${this.state.fabricFilter === fb ? "selected" : ""}>${esc(fb)}</option>`).join("")}
                </select>
              </div>
              <div class="fa-field">
                <label for="fa-style-select">Style</label>
                <select id="fa-style-select" class="fa-select">
                  <option value="">All Styles</option>
                  ${allStyles.map((st) => `<option value="${esc(st)}" ${this.state.styleFilter === st ? "selected" : ""}>${esc(st)}</option>`).join("")}
                </select>
              </div>
              <div class="fa-field">
                <label for="fa-sort-select">Sort</label>
                <select id="fa-sort-select" class="fa-select">
                  <option value="featured" ${this.state.sort === "featured" ? "selected" : ""}>Featured</option>
                  <option value="newest" ${this.state.sort === "newest" ? "selected" : ""}>Newest Drops</option>
                  <option value="price_asc" ${this.state.sort === "price_asc" ? "selected" : ""}>Price: Low to High</option>
                  <option value="price_desc" ${this.state.sort === "price_desc" ? "selected" : ""}>Price: High to Low</option>
                </select>
              </div>
              <button type="button" id="fa-reset-filters" class="fa-btn-outline" style="height:2.2rem">Reset</button>
            </div>
          </div>

          ${
            filtered.length
              ? `<div class="fa-grid">${filtered.map((item) => this.renderProductCardHtml(item)).join("")}</div>`
              : `
                <div style="background:#fff;border:1px solid var(--fa-border);border-radius:0.65rem;padding:2.5rem 1.25rem;text-align:center">
                  <h3 style="margin:0 0 0.4rem;font-family:var(--fa-editorial-font);font-size:1.15rem">No pieces match these filters</h3>
                  <p style="margin:0 0 1rem;font-size:0.86rem;color:var(--fa-muted)">Clear one or more filters to browse the full Nairobi lookbook.</p>
                  <button type="button" id="fa-empty-reset" class="fa-btn-primary">Show All Pieces</button>
                </div>
              `
          }
        </section>
      `;
    }

    renderProductCardHtml(item) {
      const img = item.media?.images?.[0] || "";
      const hasDiscount = Number(item.compareAtPrice || 0) > Number(item.price || 0);
      const pctOff = hasDiscount
        ? Math.round(((item.compareAtPrice - item.price) / item.compareAtPrice) * 100)
        : 0;
      const outOfStock = Number(item.stockQuantity ?? 1) <= 0;
      const waHref = buildWhatsappUrl(
        this.store.contact?.whatsapp || this.store.contact?.phone,
        `Habari ${this.store.name}, I'd like to order "${item.title}" (${formatKes(item.price)}). Is size ${item.sizes?.[0] || "standard"} available?`
      );

      return `
        <article class="fa-card">
          <div class="fa-card-media" data-fa-open-detail="${esc(item.id)}">
            ${img ? `<img src="${esc(img)}" alt="${esc(item.title)}" loading="lazy" decoding="async" />` : ""}
            <div class="fa-card-badges">
              ${item.badge ? `<span class="fa-tag is-brand">${esc(item.badge)}</span>` : `<span class="fa-tag is-dark">${esc(item.categoryLabel || item.category)}</span>`}
              ${
                outOfStock
                  ? `<span class="fa-tag is-dark">Sold Out</span>`
                  : hasDiscount
                    ? `<span class="fa-tag is-sale">-${pctOff}%</span>`
                    : ""
              }
            </div>
          </div>

          <div class="fa-card-body">
            <div style="font-size:0.7rem;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:var(--fa-muted)">
              ${esc(item.categoryLabel || item.category)} &middot; ${esc(item.fabric || "")}
            </div>
            <h3 class="fa-card-title" data-fa-open-detail="${esc(item.id)}">${esc(item.title)}</h3>
            <div class="fa-price-row">
              <span class="fa-price fa-tabular">${esc(formatKes(item.price))}</span>
              ${hasDiscount ? `<span class="fa-compare fa-tabular">${esc(formatKes(item.compareAtPrice))}</span>` : ""}
            </div>

            ${
              (item.colors || []).length
                ? `<div class="fa-swatch-row" aria-label="Available colors">
                    ${item.colors
                      .map(
                        (c) =>
                          `<span class="fa-swatch" style="background:${esc(c.hex)}" title="${esc(c.name)}"></span>`
                      )
                      .join("")}
                    <span style="font-size:0.72rem;color:var(--fa-muted)">${esc(item.colors[0].name)}${item.colors.length > 1 ? ` +${item.colors.length - 1}` : ""}</span>
                  </div>`
                : ""
            }

            ${
              (item.sizes || []).length
                ? `<div class="fa-size-row" aria-label="Available sizes">
                    ${item.sizes.slice(0, 5).map((sz) => `<span class="fa-size-chip">${esc(sz)}</span>`).join("")}
                    ${item.sizes.length > 5 ? `<span class="fa-size-chip">+${item.sizes.length - 5}</span>` : ""}
                  </div>`
                : ""
            }

            <div style="display:grid;grid-template-columns:1fr auto;gap:0.45rem;margin-top:auto;padding-top:0.65rem">
              <button type="button" class="fa-btn-dark" style="padding:0.48rem 0.7rem;font-size:0.74rem" data-fa-open-detail="${esc(item.id)}" ${outOfStock ? "disabled" : ""}>
                ${outOfStock ? "Out of Stock" : "Select Size & Buy"}
              </button>
              ${
                waHref
                  ? `<a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="fa-btn-wa" style="padding:0.48rem 0.65rem;font-size:0.74rem" title="Order via WhatsApp">WA</a>`
                  : ""
              }
            </div>
          </div>
        </article>
      `;
    }

    renderAtelierBannerHtml(waGeneral) {
      return `
        <section class="fa-container">
          <div class="fa-atelier-banner">
            <div>
              <span class="fa-tag is-brand" style="margin-bottom:0.55rem">Bespoke Atelier &amp; Alterations</span>
              <h2 style="margin:0;font-family:var(--fa-editorial-font);font-size:1.45rem">Need Custom Measurements, Wedding Outfits or Group Ankara?</h2>
              <p style="margin:0.45rem 0 0;font-size:0.88rem;color:var(--fa-muted)">Book a 1-on-1 fitting at our showroom or request bespoke tailoring in 5–7 working days with complimentary hem &amp; sleeve adjustments across Nairobi.</p>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:0.6rem;justify-content:flex-start">
              <button type="button" class="fa-btn-primary" data-fa-open-bespoke="1">Request Custom Fitting</button>
              ${
                waGeneral
                  ? `<a href="${esc(waGeneral)}" target="_blank" rel="noopener noreferrer" class="fa-btn-outline">Chat on WhatsApp</a>`
                  : ""
              }
            </div>
          </div>
        </section>
      `;
    }

    renderFooterHtml(categories) {
      const colorOptions = global.Store254RealEstateTheme?.COLOR_OPTIONS || [];
      const activeHex = String(this.store.theme?.primary || "#9a3412").toLowerCase();
      const zones = this.getDeliveryZones();

      return `
        <footer class="fa-footer">
          <div class="fa-container">
            <div class="fa-footer-grid">
              <div>
                <h3 style="margin:0 0 0.5rem;font-family:var(--fa-editorial-font);font-size:1.15rem;color:#fff">${esc(this.store.name)}</h3>
                <p style="margin:0 0 0.9rem;font-size:0.82rem;color:#b8afa4">${esc(this.store.description || this.store.tagline)}</p>
                <div style="display:flex;flex-wrap:wrap;gap:0.45rem">
                  <span style="font-size:0.72rem;font-weight:700;padding:0.28rem 0.65rem;border-radius:9999px;background:rgba(255,255,255,0.08);color:#e6dfd5">Powered by Store254</span>
                  ${
                    !this.isPreview
                      ? `<a href="/admin.html" style="font-size:0.72rem;font-weight:700;padding:0.28rem 0.65rem;border-radius:9999px;background:rgba(255,255,255,0.14);color:#fff;text-decoration:none">Atelier Admin &#8599;</a>`
                      : ""
                  }
                </div>
              </div>

              <div>
                <h4 style="margin:0 0 0.6rem;font-size:0.78rem;text-transform:uppercase;letter-spacing:0.06em;color:#fff">Collections</h4>
                <ul style="list-style:none;padding:0;margin:0;display:grid;gap:0.35rem;font-size:0.82rem">
                  ${categories
                    .map(
                      (c) =>
                        `<li><button type="button" data-fa-cat="${esc(c.value)}" style="background:none;border:0;padding:0;color:#d6cec2;cursor:pointer;font:inherit">${esc(c.label)}</button></li>`
                    )
                    .join("")}
                </ul>
              </div>

              <div>
                <h4 style="margin:0 0 0.6rem;font-size:0.78rem;text-transform:uppercase;letter-spacing:0.06em;color:#fff">Kenya Dispatch</h4>
                <ul style="list-style:none;padding:0;margin:0;display:grid;gap:0.35rem;font-size:0.8rem;color:#d6cec2">
                  ${zones
                    .slice(0, 4)
                    .map(
                      (z) =>
                        `<li>${esc(z.label.split("(")[0].trim())} &mdash; ${z.feeKes === 0 ? "Free" : formatKes(z.feeKes)}</li>`
                    )
                    .join("")}
                </ul>
              </div>

              <div>
                <h4 style="margin:0 0 0.6rem;font-size:0.78rem;text-transform:uppercase;letter-spacing:0.06em;color:#fff">Visit &amp; Contact</h4>
                <div style="display:grid;gap:0.35rem;font-size:0.82rem;color:#d6cec2">
                  ${this.store.contact?.phone ? `<span>${esc(this.store.contact.phone)}</span>` : ""}
                  ${this.store.contact?.email ? `<span>${esc(this.store.contact.email)}</span>` : ""}
                  ${this.store.contact?.address ? `<span>${esc(this.store.contact.address)}</span>` : ""}
                  ${this.store.contact?.hours ? `<span style="color:#a89e92">${esc(this.store.contact.hours)}</span>` : ""}
                </div>
                ${
                  this.isPreview && colorOptions.length
                    ? `
                      <div style="margin-top:0.85rem">
                        <span style="display:block;font-size:0.7rem;color:#a89e92;margin-bottom:0.35rem">Palette Preview</span>
                        <div class="fa-color-dots">
                          ${colorOptions
                            .map(
                              (c) =>
                                `<button type="button" class="fa-color-dot ${c.hex.toLowerCase() === activeHex ? "is-active" : ""}" style="background:${esc(c.hex)}" title="${esc(c.label)}" aria-label="${esc(c.label)}" data-fa-color="${esc(c.hex)}"></button>`
                            )
                            .join("")}
                        </div>
                      </div>
                    `
                    : ""
                }
              </div>
            </div>
          </div>
        </footer>
      `;
    }

    renderMobileBarHtml(bagCount, waGeneral, telHref) {
      return `
        <div class="fa-mobile-bar" aria-label="Quick shopping actions">
          ${
            telHref
              ? `<a href="${esc(telHref)}" class="fa-btn-outline" style="padding:0.5rem 0.7rem">Call</a>`
              : `<button type="button" class="fa-btn-outline" data-fa-open-bespoke="1" style="padding:0.5rem 0.7rem">Fitting</button>`
          }
          ${
            waGeneral
              ? `<a href="${esc(waGeneral)}" target="_blank" rel="noopener noreferrer" class="fa-btn-wa" style="padding:0.5rem 0.75rem">WhatsApp</a>`
              : ""
          }
          <button type="button" id="fa-mobile-bag-btn" class="fa-btn-primary">View Bag (${bagCount})</button>
        </div>
      `;
    }

    renderOverlaysShell() {
      return `
        <div id="fa-detail-modal" class="fa-modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="fa-detail-title">
          <div class="fa-modal-panel" id="fa-detail-panel"></div>
        </div>
        <div id="fa-bespoke-modal" class="fa-modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="fa-bespoke-title">
          <div class="fa-modal-panel is-narrow" id="fa-bespoke-panel"></div>
        </div>
        <div id="fa-bag-drawer" class="fa-drawer-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="fa-bag-title">
          <div class="fa-drawer-panel" id="fa-bag-panel"></div>
        </div>
      `;
    }

    openProductDetail(productId) {
      const item = this.products.find((p) => p.id === productId || p.slug === productId);
      if (!item) return;
      this.state.activeProductId = item.id;
      this.state.galleryIndex = 0;
      this.state.detailSize = item.sizes?.[0] || "One Size";
      this.state.detailColor = item.colors?.[0]?.name || "Classic";
      this.state.detailQty = 1;
      this.renderDetailModalContent(item);
      this.mountEl.querySelector("#fa-detail-modal")?.classList.remove("hidden");
      updateSeoAndJsonLd(this.store, item);
    }

    renderDetailModalContent(item) {
      const panel = this.mountEl.querySelector("#fa-detail-panel");
      if (!panel) return;
      const imgs = item.media?.images || [];
      const activeImg = imgs[this.state.galleryIndex] || imgs[0] || "";
      const hasDiscount = Number(item.compareAtPrice || 0) > Number(item.price || 0);
      const inStock = Number(item.stockQuantity ?? 1) > 0;
      const waHref = buildWhatsappUrl(
        this.store.contact?.whatsapp || this.store.contact?.phone,
        `Habari ${this.store.name}, I want to order "${item.title}" — Size: ${this.state.detailSize}, Color: ${this.state.detailColor}, Qty: ${this.state.detailQty} (${formatKes(item.price)}).`
      );

      panel.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:0.95rem 1.25rem;border-bottom:1px solid var(--fa-border)">
          <div style="min-width:0">
            <span style="font-size:0.7rem;font-weight:800;color:var(--brand-primary);text-transform:uppercase;letter-spacing:0.06em">${esc(item.categoryLabel || item.category)} ${item.sku ? `&middot; ${esc(item.sku)}` : ""}</span>
            <h2 id="fa-detail-title" style="margin:0.15rem 0 0;font-family:var(--fa-editorial-font);font-size:1.2rem">${esc(item.title)}</h2>
          </div>
          <button type="button" id="fa-detail-close" style="border:0;background:var(--fa-canvas);width:2.1rem;height:2.1rem;border-radius:9999px;font-weight:800;cursor:pointer" aria-label="Close">&times;</button>
        </div>

        <div class="fa-detail-grid">
          <div>
            <div style="aspect-ratio:4/5;border-radius:0.55rem;overflow:hidden;background:#1c1917">
              ${activeImg ? `<img src="${esc(activeImg)}" alt="${esc(item.title)}" style="width:100%;height:100%;object-fit:cover;display:block" />` : ""}
            </div>
            ${
              imgs.length > 1
                ? `<div style="display:flex;gap:0.45rem;margin-top:0.6rem;flex-wrap:wrap">
                    ${imgs
                      .map(
                        (u, idx) =>
                          `<button type="button" data-fa-gal="${idx}" style="padding:0;border:2px solid ${idx === this.state.galleryIndex ? "var(--brand-primary)" : "transparent"};border-radius:0.4rem;overflow:hidden;width:54px;height:66px;cursor:pointer;background:#1c1917"><img src="${esc(u)}" alt="" style="width:100%;height:100%;object-fit:cover" /></button>`
                      )
                      .join("")}
                  </div>`
                : ""
            }
          </div>

          <div style="display:flex;flex-direction:column;gap:0.85rem">
            <div class="fa-price-row">
              <span class="fa-price fa-tabular" style="font-size:1.4rem;color:var(--brand-primary)">${esc(formatKes(item.price))}</span>
              ${hasDiscount ? `<span class="fa-compare fa-tabular">${esc(formatKes(item.compareAtPrice))}</span>` : ""}
              <span class="fa-tag ${inStock ? "is-dark" : "is-sale"}">${inStock ? `${item.stockQuantity} in stock` : "Sold Out"}</span>
            </div>

            <p style="margin:0;font-size:0.88rem;color:var(--fa-muted)">${esc(item.description)}</p>

            ${
              (item.colors || []).length
                ? `<div>
                    <div style="font-size:0.72rem;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:0.38rem">Color: <span style="color:var(--brand-primary)">${esc(this.state.detailColor)}</span></div>
                    <div class="fa-swatch-row">
                      ${item.colors
                        .map(
                          (c) =>
                            `<button type="button" class="fa-swatch is-btn ${this.state.detailColor === c.name ? "is-active" : ""}" style="background:${esc(c.hex)}" title="${esc(c.name)}" aria-label="${esc(c.name)}" data-fa-pick-color="${esc(c.name)}"></button>`
                        )
                        .join("")}
                    </div>
                  </div>`
                : ""
            }

            ${
              (item.sizes || []).length
                ? `<div>
                    <div style="font-size:0.72rem;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:0.38rem">Select Size: <span style="color:var(--brand-primary)">${esc(this.state.detailSize)}</span></div>
                    <div class="fa-size-row" style="gap:0.4rem">
                      ${item.sizes
                        .map(
                          (sz) =>
                            `<button type="button" class="fa-size-btn ${this.state.detailSize === sz ? "is-active" : ""}" data-fa-pick-size="${esc(sz)}">${esc(sz)}</button>`
                        )
                        .join("")}
                    </div>
                  </div>`
                : ""
            }

            <div style="display:flex;align-items:center;gap:0.65rem">
              <span style="font-size:0.74rem;font-weight:800;text-transform:uppercase;color:var(--fa-muted)">Qty</span>
              <div style="display:inline-flex;align-items:center;border:1px solid var(--fa-border);border-radius:0.4rem;overflow:hidden">
                <button type="button" id="fa-qty-minus" style="border:0;background:var(--fa-canvas);padding:0.35rem 0.7rem;font-weight:800;cursor:pointer">-</button>
                <span class="fa-tabular" style="padding:0.35rem 0.75rem;font-size:0.84rem;font-weight:700">${this.state.detailQty}</span>
                <button type="button" id="fa-qty-plus" style="border:0;background:var(--fa-canvas);padding:0.35rem 0.7rem;font-weight:800;cursor:pointer">+</button>
              </div>
            </div>

            <div style="display:grid;gap:0.5rem">
              <button type="button" id="fa-add-to-bag-btn" class="fa-btn-primary" style="padding:0.7rem 1rem" ${!inStock ? "disabled" : ""}>
                ${inStock ? `Add to Shopping Bag — ${formatKes(item.price * this.state.detailQty)}` : "Currently Out of Stock"}
              </button>
              ${
                waHref
                  ? `<a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="fa-btn-wa" style="padding:0.62rem 1rem">Order Directly on WhatsApp</a>`
                  : ""
              }
            </div>

            <div style="background:var(--fa-canvas);border:1px solid var(--fa-border);border-radius:0.5rem;padding:0.75rem;display:grid;gap:0.35rem;font-size:0.78rem">
              <div><strong>Fabric:</strong> ${esc(item.fabric || "Boutique Blend")} &middot; <strong>Style:</strong> ${esc(item.style || "Contemporary")}</div>
              ${item.fitNote ? `<div><strong>Fit &amp; Sizing:</strong> ${esc(item.fitNote)}</div>` : ""}
              ${item.careNote ? `<div><strong>Care:</strong> ${esc(item.careNote)}</div>` : ""}
            </div>
          </div>
        </div>
      `;

      panel.querySelector("#fa-detail-close")?.addEventListener("click", () => {
        this.state.activeProductId = null;
        this.mountEl.querySelector("#fa-detail-modal")?.classList.add("hidden");
        updateSeoAndJsonLd(this.store, null);
      });
      panel.querySelectorAll("[data-fa-gal]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.galleryIndex = Number(btn.dataset.faGal || 0);
          this.renderDetailModalContent(item);
        });
      });
      panel.querySelectorAll("[data-fa-pick-color]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.detailColor = btn.dataset.faPickColor;
          this.renderDetailModalContent(item);
        });
      });
      panel.querySelectorAll("[data-fa-pick-size]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.detailSize = btn.dataset.faPickSize;
          this.renderDetailModalContent(item);
        });
      });
      panel.querySelector("#fa-qty-minus")?.addEventListener("click", () => {
        this.state.detailQty = Math.max(1, this.state.detailQty - 1);
        this.renderDetailModalContent(item);
      });
      panel.querySelector("#fa-qty-plus")?.addEventListener("click", () => {
        const cap = Math.max(1, Number(item.stockQuantity || 10));
        this.state.detailQty = Math.min(cap, this.state.detailQty + 1);
        this.renderDetailModalContent(item);
      });
      panel.querySelector("#fa-add-to-bag-btn")?.addEventListener("click", () => {
        this.addToBag(item, this.state.detailSize, this.state.detailColor, this.state.detailQty);
        this.state.activeProductId = null;
        this.mountEl.querySelector("#fa-detail-modal")?.classList.add("hidden");
        this.openBagDrawer();
      });
    }

    addToBag(product, size, color, quantity = 1) {
      const sz = size || product.sizes?.[0] || "One Size";
      const cl = color || product.colors?.[0]?.name || "Classic";
      const key = `${product.id}::${sz}::${cl}`;
      const existing = this.state.bag.find((b) => b.key === key);
      if (existing) {
        existing.quantity += Number(quantity || 1);
      } else {
        this.state.bag.push({
          key,
          productId: product.id,
          title: product.title,
          price: Number(product.price || 0),
          size: sz,
          color: cl,
          image: product.media?.images?.[0] || "",
          quantity: Number(quantity || 1),
        });
      }
      this.state.orderFeedback = null;
      this.saveBag();
    }

    openBagDrawer() {
      this.state.bagOpen = true;
      this.render();
    }

    renderBagDrawerContent() {
      const panel = this.mountEl.querySelector("#fa-bag-panel");
      if (!panel) return;
      const zones = this.getDeliveryZones();
      const selectedZone = zones.find((z) => z.id === this.state.checkoutZoneId) || zones[0];
      const subtotal = this.getBagSubtotal();
      const deliveryFee = this.state.bag.length ? Number(selectedZone?.feeKes || 0) : 0;
      const totalKes = subtotal + deliveryFee;
      const isPickup = selectedZone?.id === "pickup";

      panel.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:1rem 1.2rem;border-bottom:1px solid var(--fa-border)">
          <div>
            <h2 id="fa-bag-title" style="margin:0;font-family:var(--fa-editorial-font);font-size:1.15rem">Shopping Bag (${this.getBagCount()})</h2>
            <p style="margin:0.1rem 0 0;font-size:0.74rem;color:var(--fa-muted)">Same-day Nairobi dispatch &amp; M-Pesa checkout</p>
          </div>
          <button type="button" id="fa-bag-close" style="border:0;background:var(--fa-canvas);width:2rem;height:2rem;border-radius:9999px;font-weight:800;cursor:pointer" aria-label="Close">&times;</button>
        </div>

        <div style="flex:1;overflow-y:auto;padding:1rem 1.2rem;display:grid;gap:0.9rem;align-content:start">
          ${
            this.state.orderFeedback
              ? `<div style="padding:0.75rem;border-radius:0.5rem;font-size:0.82rem;font-weight:700;background:${this.state.orderFeedback.ok ? "#ecfdf5" : "#fef2f2"};color:${this.state.orderFeedback.ok ? "#065f46" : "#991b1b"};border:1px solid ${this.state.orderFeedback.ok ? "#a7f3d0" : "#fecaca"}">${esc(this.state.orderFeedback.message)}</div>`
              : ""
          }
          ${
            this.state.bag.length
              ? `
                <div style="display:grid;gap:0.7rem">
                  ${this.state.bag
                    .map(
                      (item) => `
                        <div style="display:grid;grid-template-columns:56px 1fr;gap:0.7rem;padding-bottom:0.7rem;border-bottom:1px solid var(--fa-border)">
                          <img src="${esc(item.image)}" alt="${esc(item.title)}" style="width:56px;height:70px;object-fit:cover;border-radius:0.35rem;background:#1c1917" />
                          <div style="min-width:0">
                            <div style="display:flex;justify-content:space-between;gap:0.4rem">
                              <strong style="font-size:0.84rem;line-height:1.25">${esc(item.title)}</strong>
                              <button type="button" data-fa-bag-remove="${esc(item.key)}" style="border:0;background:none;color:var(--fa-muted);cursor:pointer;font-size:0.78rem" title="Remove">&times;</button>
                            </div>
                            <div style="font-size:0.73rem;color:var(--fa-muted);margin:0.18rem 0 0.35rem">${esc(item.size)} &middot; ${esc(item.color)}</div>
                            <div style="display:flex;align-items:center;justify-content:space-between">
                              <div style="display:inline-flex;align-items:center;border:1px solid var(--fa-border);border-radius:0.3rem">
                                <button type="button" data-fa-bag-dec="${esc(item.key)}" style="border:0;background:var(--fa-canvas);padding:0.15rem 0.48rem;cursor:pointer;font-weight:700">-</button>
                                <span class="fa-tabular" style="padding:0.15rem 0.48rem;font-size:0.76rem;font-weight:700">${item.quantity}</span>
                                <button type="button" data-fa-bag-inc="${esc(item.key)}" style="border:0;background:var(--fa-canvas);padding:0.15rem 0.48rem;cursor:pointer;font-weight:700">+</button>
                              </div>
                              <strong class="fa-tabular" style="font-size:0.84rem">${esc(formatKes(item.price * item.quantity))}</strong>
                            </div>
                          </div>
                        </div>
                      `
                    )
                    .join("")}
                </div>

                <form id="fa-checkout-form" style="display:grid;gap:0.65rem;padding-top:0.25rem">
                  <div class="fa-field">
                    <label for="fa-chk-zone">Delivery / Pickup Zone *</label>
                    <select id="fa-chk-zone" class="fa-select">
                      ${zones
                        .map(
                          (z) =>
                            `<option value="${esc(z.id)}" ${z.id === selectedZone?.id ? "selected" : ""}>${esc(z.label)} (${z.feeKes === 0 ? "Free" : formatKes(z.feeKes)})</option>`
                        )
                        .join("")}
                    </select>
                  </div>
                  <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.55rem">
                    <div class="fa-field">
                      <label for="fa-chk-name">Full Name *</label>
                      <input id="fa-chk-name" required class="fa-input" placeholder="e.g. Faith Wambui" />
                    </div>
                    <div class="fa-field">
                      <label for="fa-chk-phone">Phone / M-Pesa *</label>
                      <input id="fa-chk-phone" type="tel" required class="fa-input" placeholder="07XX XXX XXX" />
                    </div>
                  </div>
                  <div class="fa-field">
                    <label for="fa-chk-email">Email Address *</label>
                    <input id="fa-chk-email" type="email" required class="fa-input" placeholder="faith@example.com" />
                  </div>
                  <div class="fa-field">
                    <label for="fa-chk-address">${isPickup ? "Pickup Time / Note" : "Estate, Street & Landmark *"}</label>
                    <input id="fa-chk-address" ${isPickup ? "" : "required minlength=\"5\""} class="fa-input" placeholder="${isPickup ? "e.g. Collecting today at 4 PM" : "e.g. Kilimani, Rose Ave near Yaya Centre"}" />
                  </div>
                  <div class="fa-field">
                    <label for="fa-chk-pay">Payment Method</label>
                    <select id="fa-chk-pay" class="fa-select">
                      <option value="CASH_ON_DELIVERY" ${this.state.paymentMethod === "CASH_ON_DELIVERY" ? "selected" : ""}>Pay on Delivery (Cash / M-Pesa on Arrival)</option>
                      <option value="MPESA" ${this.state.paymentMethod === "MPESA" ? "selected" : ""}>M-Pesa STK Push Now</option>
                    </select>
                  </div>
                  <div class="fa-field">
                    <label for="fa-chk-notes">Sizing or Alteration Note (Optional)</label>
                    <input id="fa-chk-notes" class="fa-input" placeholder="e.g. Hem length 56 inches or gift wrap" />
                  </div>

                  <div style="background:var(--fa-canvas);border:1px solid var(--fa-border);border-radius:0.5rem;padding:0.75rem;display:grid;gap:0.28rem;font-size:0.82rem" class="fa-tabular">
                    <div style="display:flex;justify-content:space-between"><span>Items Subtotal</span><strong>${esc(formatKes(subtotal))}</strong></div>
                    <div style="display:flex;justify-content:space-between"><span>Dispatch (${esc(selectedZone?.eta || "")})</span><strong>${deliveryFee === 0 ? "Free" : esc(formatKes(deliveryFee))}</strong></div>
                    <div style="display:flex;justify-content:space-between;padding-top:0.35rem;border-top:1px solid var(--fa-border);font-size:0.95rem"><strong>Total</strong><strong style="color:var(--brand-primary)">${esc(formatKes(totalKes))}</strong></div>
                  </div>

                  <button type="submit" id="fa-place-order-btn" class="fa-btn-primary" style="padding:0.7rem">Confirm Order (${esc(formatKes(totalKes))})</button>
                </form>
              `
              : `<div style="text-align:center;padding:2.5rem 1rem">
                  <p style="margin:0 0 0.85rem;font-size:0.9rem;color:var(--fa-muted)">Your shopping bag is currently empty.</p>
                  <button type="button" id="fa-empty-bag-browse" class="fa-btn-primary">Browse Lookbook</button>
                </div>`
          }
        </div>
      `;

      panel.querySelector("#fa-bag-close")?.addEventListener("click", () => {
        this.state.bagOpen = false;
        this.mountEl.querySelector("#fa-bag-drawer")?.classList.add("hidden");
      });
      panel.querySelector("#fa-empty-bag-browse")?.addEventListener("click", () => {
        this.state.bagOpen = false;
        this.mountEl.querySelector("#fa-bag-drawer")?.classList.add("hidden");
      });
      panel.querySelectorAll("[data-fa-bag-remove]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.bag = this.state.bag.filter((b) => b.key !== btn.dataset.faBagRemove);
          this.saveBag();
          this.render();
        });
      });
      panel.querySelectorAll("[data-fa-bag-dec]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const target = this.state.bag.find((b) => b.key === btn.dataset.faBagDec);
          if (target) {
            target.quantity -= 1;
            if (target.quantity <= 0) {
              this.state.bag = this.state.bag.filter((b) => b.key !== target.key);
            }
          }
          this.saveBag();
          this.render();
        });
      });
      panel.querySelectorAll("[data-fa-bag-inc]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const target = this.state.bag.find((b) => b.key === btn.dataset.faBagInc);
          if (target) target.quantity += 1;
          this.saveBag();
          this.render();
        });
      });
      panel.querySelector("#fa-chk-zone")?.addEventListener("change", (ev) => {
        this.state.checkoutZoneId = ev.target.value;
        this.renderBagDrawerContent();
      });
      panel.querySelector("#fa-chk-pay")?.addEventListener("change", (ev) => {
        this.state.paymentMethod = ev.target.value;
      });
      panel.querySelector("#fa-checkout-form")?.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const btn = panel.querySelector("#fa-place-order-btn");
        if (btn) {
          btn.disabled = true;
          btn.textContent = "Placing order...";
        }
        const addressVal = panel.querySelector("#fa-chk-address")?.value.trim() || "";
        const payload = {
          customerName: panel.querySelector("#fa-chk-name")?.value.trim(),
          customerPhone: panel.querySelector("#fa-chk-phone")?.value.trim(),
          customerEmail: panel.querySelector("#fa-chk-email")?.value.trim(),
          paymentMethod: panel.querySelector("#fa-chk-pay")?.value || "CASH_ON_DELIVERY",
          deliveryAddress: addressVal.length >= 5 ? addressVal : isPickup ? "Collect at Atelier Showroom" : addressVal,
          shippingAddress: {
            zoneId: selectedZone?.id || "nairobi-cbd",
            zoneLabel: selectedZone?.label || "Nairobi Delivery",
            deliveryFeeKes: deliveryFee,
            address: addressVal || "Atelier Pickup",
          },
          notes: [
            this.state.bag.map((i) => `${i.title} (${i.size}, ${i.color}) x${i.quantity}`).join("; "),
            panel.querySelector("#fa-chk-notes")?.value.trim(),
          ]
            .filter(Boolean)
            .join(" | "),
          items: this.state.bag.map((b) => ({
            itemId: b.productId,
            quantity: b.quantity,
          })),
          bagSummary: this.state.bag.slice(),
          totalKes,
        };
        const result = await this.submitOrder(payload);
        this.state.orderFeedback = result;
        if (result.ok) {
          this.state.bag = [];
          this.saveBag();
        }
        this.render();
      });
    }

    openBespokeModal() {
      this.state.bespokeOpen = true;
      this.renderBespokeModalContent();
      this.mountEl.querySelector("#fa-bespoke-modal")?.classList.remove("hidden");
    }

    renderBespokeModalContent() {
      const panel = this.mountEl.querySelector("#fa-bespoke-panel");
      if (!panel) return;
      const defaultDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

      panel.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:1rem 1.25rem;border-bottom:1px solid var(--fa-border)">
          <div>
            <h2 id="fa-bespoke-title" style="margin:0;font-family:var(--fa-editorial-font);font-size:1.15rem">Book Bespoke Fitting / Styling</h2>
            <p style="margin:0.15rem 0 0;font-size:0.76rem;color:var(--fa-muted)">${esc(this.store.contact?.address || this.store.name)}</p>
          </div>
          <button type="button" id="fa-bespoke-close" style="border:0;background:var(--fa-canvas);width:2rem;height:2rem;border-radius:9999px;font-weight:800;cursor:pointer" aria-label="Close">&times;</button>
        </div>
        <form id="fa-bespoke-form" style="padding:1.25rem;display:grid;gap:0.7rem">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.6rem">
            <div class="fa-field">
              <label for="fa-bsp-name">Your Name *</label>
              <input id="fa-bsp-name" required class="fa-input" placeholder="e.g. Brenda Muthoni" />
            </div>
            <div class="fa-field">
              <label for="fa-bsp-phone">Phone / WhatsApp *</label>
              <input id="fa-bsp-phone" type="tel" required class="fa-input" placeholder="07XX XXX XXX" />
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.6rem">
            <div class="fa-field">
              <label for="fa-bsp-date">Preferred Date *</label>
              <input id="fa-bsp-date" type="date" required class="fa-input" value="${defaultDate}" />
            </div>
            <div class="fa-field">
              <label for="fa-bsp-time">Preferred Time</label>
              <select id="fa-bsp-time" class="fa-select">
                <option value="10:00 AM">10:00 AM</option>
                <option value="12:30 PM">12:30 PM</option>
                <option value="03:00 PM">03:00 PM</option>
                <option value="05:00 PM">05:00 PM</option>
              </select>
            </div>
          </div>
          <div class="fa-field">
            <label for="fa-bsp-notes">Outfit Type, Measurements or Fabric Request</label>
            <textarea id="fa-bsp-notes" rows="3" class="fa-input" placeholder="e.g. Custom 2-piece linen suit in Ivory Sand, or Kitenge bridal party outfits..."></textarea>
          </div>
          <div id="fa-bsp-feedback" style="display:none;font-size:0.8rem;font-weight:700;padding:0.55rem 0.75rem;border-radius:0.45rem"></div>
          <button type="submit" class="fa-btn-primary">Confirm Fitting Request</button>
        </form>
      `;

      panel.querySelector("#fa-bespoke-close")?.addEventListener("click", () => {
        this.state.bespokeOpen = false;
        this.mountEl.querySelector("#fa-bespoke-modal")?.classList.add("hidden");
      });
      panel.querySelector("#fa-bespoke-form")?.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fb = panel.querySelector("#fa-bsp-feedback");
        const payload = {
          inquiryType: "LEAD_REQUEST",
          customerName: panel.querySelector("#fa-bsp-name")?.value.trim(),
          customerPhone: panel.querySelector("#fa-bsp-phone")?.value.trim(),
          preferredDate: panel.querySelector("#fa-bsp-date")?.value,
          preferredTime: panel.querySelector("#fa-bsp-time")?.value,
          message: panel.querySelector("#fa-bsp-notes")?.value.trim() || "Custom atelier fitting inquiry",
        };
        const result = await this.submitInquiry(payload);
        if (fb) {
          fb.style.display = "block";
          fb.style.background = result.ok ? "#ecfdf5" : "#fef2f2";
          fb.style.color = result.ok ? "#065f46" : "#991b1b";
          fb.textContent = result.message;
        }
        if (result.ok) panel.querySelector("#fa-bespoke-form")?.reset();
      });
    }

    async submitOrder(payload) {
      if (typeof this.apiSubmitOrder === "function") {
        return this.apiSubmitOrder(payload);
      }
      return {
        ok: true,
        message: `Order simulated in preview mode (${formatKes(payload.totalKes)}). Connect your Store254 store for live M-Pesa STK Push & order tracking.`,
      };
    }

    async submitInquiry(payload) {
      if (typeof this.apiSubmitInquiry === "function") {
        return this.apiSubmitInquiry(payload);
      }
      return {
        ok: true,
        message: "Fitting request recorded (preview mode). Connect your Store254 storefront to save live bookings.",
      };
    }

    bindEvents() {
      const reRenderPreservingInput = (inputEl, updateFn) => {
        const id = inputEl?.id;
        const start = typeof inputEl?.selectionStart === "number" ? inputEl.selectionStart : null;
        const end = typeof inputEl?.selectionEnd === "number" ? inputEl.selectionEnd : null;
        updateFn(inputEl?.value || "");
        this.render();
        if (id) {
          const restored = this.mountEl.querySelector(`#${id}`);
          if (restored) {
            restored.focus();
            if (start !== null && end !== null && typeof restored.setSelectionRange === "function") {
              try {
                restored.setSelectionRange(start, end);
              } catch {
                // Ignore non-selectable inputs
              }
            }
          }
        }
      };

      this.mountEl.querySelectorAll("[data-fa-cat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.category = btn.dataset.faCat || "all";
          this.render();
          this.mountEl.querySelector("#fa-catalog")?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      });

      this.mountEl.querySelector("#fa-search-input")?.addEventListener("input", (ev) => {
        reRenderPreservingInput(ev.target, (v) => {
          this.state.searchQuery = v;
        });
      });

      this.mountEl.querySelector("#fa-size-select")?.addEventListener("change", (ev) => {
        this.state.sizeFilter = ev.target.value;
        this.render();
      });
      this.mountEl.querySelector("#fa-color-select")?.addEventListener("change", (ev) => {
        this.state.colorFilter = ev.target.value;
        this.render();
      });
      this.mountEl.querySelector("#fa-fabric-select")?.addEventListener("change", (ev) => {
        this.state.fabricFilter = ev.target.value;
        this.render();
      });
      this.mountEl.querySelector("#fa-style-select")?.addEventListener("change", (ev) => {
        this.state.styleFilter = ev.target.value;
        this.render();
      });
      this.mountEl.querySelector("#fa-sort-select")?.addEventListener("change", (ev) => {
        this.state.sort = ev.target.value;
        this.render();
      });

      const resetFilters = () => {
        this.state.category = "all";
        this.state.searchQuery = "";
        this.state.sizeFilter = "";
        this.state.colorFilter = "";
        this.state.fabricFilter = "";
        this.state.styleFilter = "";
        this.state.sort = "featured";
        this.render();
      };
      this.mountEl.querySelector("#fa-reset-filters")?.addEventListener("click", resetFilters);
      this.mountEl.querySelector("#fa-empty-reset")?.addEventListener("click", resetFilters);

      this.mountEl.querySelectorAll("[data-fa-open-detail]").forEach((el) => {
        el.addEventListener("click", () => this.openProductDetail(el.dataset.faOpenDetail));
      });

      this.mountEl.querySelector("#fa-open-bag-btn")?.addEventListener("click", () => this.openBagDrawer());
      this.mountEl.querySelector("#fa-view-bag-inline")?.addEventListener("click", () => this.openBagDrawer());
      this.mountEl.querySelector("#fa-mobile-bag-btn")?.addEventListener("click", () => this.openBagDrawer());

      this.mountEl.querySelectorAll("[data-fa-open-bespoke]").forEach((btn) => {
        btn.addEventListener("click", () => this.openBespokeModal());
      });

      this.mountEl.querySelectorAll("[data-fa-color]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const hex = btn.dataset.faColor;
          this.store.theme.primary = hex;
          if (this.onColorChange) this.onColorChange(hex);
          this.render();
        });
      });

      this.mountEl.querySelector("#fa-detail-modal")?.addEventListener("click", (ev) => {
        if (ev.target === ev.currentTarget) {
          this.state.activeProductId = null;
          ev.currentTarget.classList.add("hidden");
          updateSeoAndJsonLd(this.store, null);
        }
      });
      this.mountEl.querySelector("#fa-bespoke-modal")?.addEventListener("click", (ev) => {
        if (ev.target === ev.currentTarget) {
          this.state.bespokeOpen = false;
          ev.currentTarget.classList.add("hidden");
        }
      });
      this.mountEl.querySelector("#fa-bag-drawer")?.addEventListener("click", (ev) => {
        if (ev.target === ev.currentTarget) {
          this.state.bagOpen = false;
          ev.currentTarget.classList.add("hidden");
        }
      });

      if (typeof window !== "undefined") {
        if (this._onKeyDown) window.removeEventListener("keydown", this._onKeyDown);
        this._onKeyDown = (ev) => {
          if (ev.key === "Escape") {
            this.state.activeProductId = null;
            this.state.bagOpen = false;
            this.state.bespokeOpen = false;
            this.mountEl.querySelector("#fa-detail-modal")?.classList.add("hidden");
            this.mountEl.querySelector("#fa-bag-drawer")?.classList.add("hidden");
            this.mountEl.querySelector("#fa-bespoke-modal")?.classList.add("hidden");
          }
        };
        window.addEventListener("keydown", this._onKeyDown);
      }
    }
  }

  global.Store254FashionApp = Store254FashionApp;
})(typeof window !== "undefined" ? window : globalThis);
