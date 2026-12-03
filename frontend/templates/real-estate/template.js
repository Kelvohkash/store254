(function (global) {
  "use strict";

  function escapeHtml(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatKes(amount, period) {
    const num = Number(amount || 0);
    if (!Number.isFinite(num) || num <= 0) return "Price on Request";
    const formatted = `KES ${num.toLocaleString("en-KE")}`;
    if (period === "month") return `${formatted} / mo`;
    if (period === "year") return `${formatted} / yr`;
    return formatted;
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

  function buildListingWhatsappMessage(agency, listing) {
    const priceLabel = formatKes(listing?.price?.amount, listing?.price?.period);
    const loc = [listing?.location?.town, listing?.location?.county].filter(Boolean).join(", ");
    return `Hi ${agency.name}, I'm interested in ${listing.title} in ${loc || "Kenya"} listed at ${priceLabel}. Is it still available?`;
  }

  function updateSeoAndOpenGraph(agency, listing) {
    if (typeof document === "undefined") return;
    const title = listing
      ? `${listing.title} (${formatKes(listing.price.amount, listing.price.period)}) | ${agency.name}`
      : `${agency.name} — ${agency.tagline}`;
    const desc = listing
      ? `${listing.title} in ${listing.location.town}, ${listing.location.county}. ${listing.description}`.slice(0, 160)
      : agency.description || agency.tagline;
    const img = listing?.media?.images?.[0] || agency.heroBannerUrl || agency.logoUrl || "";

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

    const ldId = "re-template-jsonld";
    let ldScript = document.getElementById(ldId);
    if (!ldScript) {
      ldScript = document.createElement("script");
      ldScript.id = ldId;
      ldScript.type = "application/ld+json";
      document.head.appendChild(ldScript);
    }
    const payload = listing
      ? {
          "@context": "https://schema.org",
          "@type": "RealEstateListing",
          name: listing.title,
          description: listing.description,
          datePosted: listing.createdAt,
          offers: {
            "@type": "Offer",
            price: listing.price.amount,
            priceCurrency: "KES",
            availability:
              listing.status === "sold"
                ? "https://schema.org/SoldOut"
                : "https://schema.org/InStock",
          },
          address: {
            "@type": "PostalAddress",
            addressLocality: listing.location.town,
            addressRegion: listing.location.county,
            addressCountry: "KE",
          },
        }
      : {
          "@context": "https://schema.org",
          "@type": "RealEstateAgent",
          name: agency.name,
          description: agency.description || agency.tagline,
          telephone: agency.contact.phone || undefined,
          email: agency.contact.email || undefined,
        };
    ldScript.textContent = JSON.stringify(payload);
  }

  class RealEstateStorefrontApp {
    constructor(options) {
      this.mountEl = options.mountEl;
      this.agency = options.agency;
      this.listings = Array.isArray(options.listings) ? options.listings : [];
      this.isPreview = Boolean(options.isPreview);
      this.onColorChange = options.onColorChange || null;
      this.onConfigChange = options.onConfigChange || null;
      this.apiSubmitInquiry = options.apiSubmitInquiry || null;

      this.state = {
        tab: "all", // all | sale | land | commercial | off-plan
        locationQuery: "",
        categoryFilter: "",
        houseTypeFilter: "",
        bedroomsFilter: "",
        plotSizeFilter: "",
        acresFilter: "",
        titleStatusFilter: "",
        amenityFilter: "",
        minPrice: "",
        maxPrice: "",
        sort: "featured",
        activeListingId: null,
        galleryIndex: 0,
        detailTab: "photos", // photos | video | map
        calcMonths: 12,
        calcDepositPct: 30,
      };
    }

    getEnabledCapabilities() {
      const cfg = this.agency?.templateConfig || {};
      const propTypes = new Set(cfg.propertyTypes || ["houses", "apartments", "land", "commercial", "off-plan"]);
      const txTypes = new Set(cfg.transactionTypes || ["sale", "installment"]);
      return {
        propTypes,
        txTypes,
        hasHouses: propTypes.has("houses"),
        hasApartments: propTypes.has("apartments"),
        hasLand: propTypes.has("land"),
        hasCommercial: propTypes.has("commercial"),
        hasOffPlan: propTypes.has("off-plan"),
        hasResidential: propTypes.has("houses") || propTypes.has("apartments") || propTypes.has("off-plan"),
        hasSale: txTypes.has("sale") || txTypes.has("installment"),
        hasInstallment: txTypes.has("installment"),
      };
    }

    getSearchTabs() {
      const caps = this.getEnabledCapabilities();
      const tabs = [{ id: "all", label: "All Properties" }];
      if (caps.hasSale) tabs.push({ id: "sale", label: "Houses & Apts" });
      if (caps.hasLand) tabs.push({ id: "land", label: "Land & Plots" });
      if (caps.hasCommercial) tabs.push({ id: "commercial", label: "Commercial" });
      if (caps.hasOffPlan) tabs.push({ id: "off-plan", label: "Projects" });
      return tabs;
    }

    getFilteredListings() {
      const s = this.state;
      const locQ = String(s.locationQuery || "").trim().toLowerCase();
      const minP = Number(s.minPrice) || 0;
      const maxP = Number(s.maxPrice) || 0;

      const filtered = this.listings.filter((item) => {
        if (s.tab === "sale" && item.category === "land") return false;
        if (s.tab === "land" && item.category !== "land") return false;
        if (s.tab === "commercial" && item.category !== "commercial") return false;
        if (s.tab === "off-plan" && item.category !== "off-plan") return false;

        if (s.categoryFilter && item.category !== s.categoryFilter) return false;

        if (locQ) {
          const hay = [
            item.title,
            item.location?.county,
            item.location?.town,
            item.location?.estate,
            item.location?.landmarkDistance,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!hay.includes(locQ)) return false;
        }

        if (s.bedroomsFilter !== "") {
          const wantBed = s.bedroomsFilter;
          const actual = item.specs?.bedrooms;
          if (wantBed === "5+") {
            if (!(Number(actual) >= 5)) return false;
          } else if (String(actual ?? "") !== String(wantBed)) {
            return false;
          }
        }

        if (s.houseTypeFilter) {
          const hType = `${item.specs?.houseType || ""} ${item.title || ""}`.toLowerCase();
          if (!hType.includes(s.houseTypeFilter.toLowerCase())) return false;
        }

        if (s.plotSizeFilter) {
          const plot = String(item.specs?.plotSize || "").toLowerCase();
          if (!plot.includes(s.plotSizeFilter.toLowerCase())) return false;
        }

        if (s.acresFilter) {
          const ac = `${item.specs?.acres || ""} ${item.specs?.plotSize || ""} ${item.title || ""}`.toLowerCase();
          if (!ac.includes(s.acresFilter.toLowerCase())) return false;
        }

        if (s.titleStatusFilter) {
          const badge = `${item.verificationBadge || ""} ${item.specs?.titleType || ""}`.toLowerCase();
          if (!badge.includes(s.titleStatusFilter.toLowerCase())) return false;
        }

        if (s.amenityFilter) {
          const amText = `${(item.amenities || []).join(" ")} ${item.description || ""} ${item.location?.landmarkDistance || ""}`.toLowerCase();
          if (!amText.includes(s.amenityFilter.toLowerCase())) return false;
        }

        if (minP > 0 && Number(item.price?.amount || 0) < minP) return false;
        if (maxP > 0 && Number(item.price?.amount || 0) > maxP) return false;
        return true;
      });

      return filtered.sort((a, b) => {
        if (s.sort === "price_asc") return (a.price?.amount || 0) - (b.price?.amount || 0);
        if (s.sort === "price_desc") return (b.price?.amount || 0) - (a.price?.amount || 0);
        if (s.sort === "newest") return String(b.createdAt).localeCompare(String(a.createdAt));
        const rank = (st) => (st === "featured" ? 0 : st === "available" ? 1 : st === "reserved" ? 2 : 3);
        return rank(a.status) - rank(b.status);
      });
    }

    render() {
      if (!this.mountEl) return;
      if (global.Store254RealEstateTheme) {
        global.Store254RealEstateTheme.applyBrandTheme(
          this.agency.theme?.primary || "#16805a",
          this.mountEl
        );
      }

      const caps = this.getEnabledCapabilities();
      const tabs = this.getSearchTabs();
      const filtered = this.getFilteredListings();
      const waGeneral = buildWhatsappUrl(
        this.agency.contact.whatsapp || this.agency.contact.phone,
        `Hi ${this.agency.name}, I would like to inquire about available properties.`
      );
      const telHref = this.agency.contact.phone ? `tel:${this.agency.contact.phone}` : "";

      const locations = Array.from(
        new Set(
          this.listings
            .flatMap((l) => [l.location?.town, l.location?.county])
            .filter(Boolean)
        )
      );

      this.mountEl.className = "re-template-root";
      this.mountEl.innerHTML = `
        ${this.renderHeaderHtml(tabs, waGeneral)}
        ${this.renderHeroSearchHtml(tabs, locations, caps)}
        ${this.renderTrustBannerHtml(caps)}
        ${this.renderListingsSectionHtml(filtered, caps)}
        ${caps.hasLand ? this.renderLandTimelineHtml() : ""}
        ${this.renderAboutAndLeadSectionHtml(caps)}
        ${this.renderFooterHtml(tabs, locations)}
        ${waGeneral ? `<a class="re-floating-wa" href="${escapeHtml(waGeneral)}" target="_blank" rel="noopener noreferrer">💬 Chat on WhatsApp</a>` : ""}
        ${this.renderMobileBottomBar(waGeneral, telHref)}
        ${this.renderModalsShell()}
      `;

      this.bindEvents();
      updateSeoAndOpenGraph(this.agency, null);
    }

    renderHeaderHtml(tabs, waGeneral) {
      const initial = escapeHtml((this.agency.name || "R").slice(0, 1).toUpperCase());
      const logoInner = this.agency.logoUrl
        ? `<img src="${escapeHtml(this.agency.logoUrl)}" alt="${escapeHtml(this.agency.name)}" />`
        : initial;

      return `
        <header class="re-header">
          <div class="re-container re-header-inner">
            <a href="#re-top" class="re-brand-link">
              <span class="re-brand-logo">${logoInner}</span>
              <span style="min-width:0">
                <span class="re-brand-name" style="display:block">${escapeHtml(this.agency.name)}</span>
                <span class="re-brand-sub" style="display:block">${escapeHtml(this.agency.contact?.offices?.[0]?.address || "Verified Kenyan Properties")}</span>
              </span>
            </a>

            <nav class="re-nav-links" aria-label="Property categories">
              ${tabs
                .filter((t) => t.id !== "all")
                .map(
                  (t) =>
                    `<button type="button" class="re-nav-btn ${this.state.tab === t.id ? "is-active" : ""}" data-re-tab="${escapeHtml(t.id)}">${escapeHtml(t.label)}</button>`
                )
                .join("")}
            </nav>

            <div class="re-header-actions">
              ${
                waGeneral
                  ? `<a href="${escapeHtml(waGeneral)}" target="_blank" rel="noopener noreferrer" class="re-btn-secondary" style="display:none" id="re-header-wa-link">WhatsApp</a>`
                  : ""
              }
              <button type="button" class="re-btn-primary" data-re-open-visit="">
                Book a Site Visit
              </button>
            </div>
          </div>
        </header>
      `;
    }

    renderHeroSearchHtml(tabs, locations) {
      const bgStyle = this.agency.heroBannerUrl
        ? `style="background-image:url('${escapeHtml(this.agency.heroBannerUrl)}')"`
        : "";

      return `
        <section id="re-top" class="re-hero">
          <div class="re-hero-bg" ${bgStyle}></div>
          <div class="re-hero-overlay"></div>
          <div class="re-container re-hero-content">
            <span class="re-hero-kicker">🇰🇪 Verified Kenyan Real Estate • Ready Title Deeds</span>
            <h1 class="re-hero-title">${escapeHtml(this.agency.tagline)}</h1>
            <p class="re-hero-sub">${escapeHtml(this.agency.description || "")}</p>

            <div class="re-search-shell">
              <div class="re-search-tabs" role="tablist" aria-label="Listing search tabs">
                ${tabs
                  .map(
                    (t) =>
                      `<button type="button" role="tab" aria-selected="${this.state.tab === t.id}" class="re-search-tab ${this.state.tab === t.id ? "is-active" : ""}" data-re-tab="${escapeHtml(t.id)}">${escapeHtml(t.label)}</button>`
                  )
                  .join("")}
              </div>
              <form id="re-hero-search-form" class="re-search-grid">
                <div class="re-field">
                  <label for="re-loc-input">Location (County / Town / Estate)</label>
                  <input id="re-loc-input" class="re-input" list="re-location-suggestions" placeholder="e.g. Syokimau, Kilimani, Kitengela, Ruaka" value="${escapeHtml(this.state.locationQuery)}" />
                  <datalist id="re-location-suggestions">
                    ${locations.map((loc) => `<option value="${escapeHtml(loc)}"></option>`).join("")}
                  </datalist>
                </div>
                <div class="re-field">
                  <label for="re-min-price">Min Price (KES)</label>
                  <input id="re-min-price" type="number" min="0" step="10000" class="re-input re-tabular" placeholder="e.g. 500,000" value="${escapeHtml(this.state.minPrice)}" />
                </div>
                <div class="re-field">
                  <label for="re-max-price">Max Price (KES)</label>
                  <input id="re-max-price" type="number" min="0" step="10000" class="re-input re-tabular" placeholder="e.g. 20,000,000" value="${escapeHtml(this.state.maxPrice)}" />
                </div>
                <button type="submit" class="re-btn-primary" style="height:2.6rem;padding-inline:1.35rem">
                  Search Properties
                </button>
              </form>
            </div>
          </div>
        </section>
      `;
    }

    renderTrustBannerHtml(caps) {
      const trust = this.agency.templateConfig?.trustSignals || {};
      const stats = this.agency.stats || { yearsExperience: 5, propertiesSold: 120, happyClients: 300 };
      const signals = [];
      if (trust.readyTitleDeeds !== false) {
        signals.push({ icon: "📜", title: "Ready Title Deeds", sub: "Ardhisasa verifiable searches" });
      }
      if (trust.verifiedProperties !== false) {
        signals.push({ icon: "✓", title: "Verified Properties", sub: "Due diligence completed" });
      }
      if (trust.freeSiteVisits !== false) {
        signals.push({ icon: "🚐", title: "Free Site Visits", sub: "Guided property tours" });
      }
      if (caps.hasInstallment && trust.flexibleInstallments !== false) {
        signals.push({ icon: "💳", title: "Flexible Installments", sub: "Pay deposit + monthly plan" });
      }
      signals.push({
        icon: "🏠",
        title: `${Number(stats.happyClients || 300).toLocaleString()}+ Happy Clients`,
        sub: `${Number(stats.propertiesSold || 120).toLocaleString()}+ deals closed`,
      });

      return `
        <section class="re-trust-strip" aria-label="Agency trust highlights">
          <div class="re-container">
            <div class="re-trust-grid">
              ${signals
                .slice(0, 5)
                .map(
                  (sig) => `
                  <div class="re-trust-item">
                    <span class="re-trust-icon" aria-hidden="true">${sig.icon}</span>
                    <span class="re-trust-text">
                      <strong>${escapeHtml(sig.title)}</strong>
                      <span>${escapeHtml(sig.sub)}</span>
                    </span>
                  </div>`
                )
                .join("")}
            </div>
          </div>
        </section>
      `;
    }

    renderListingsSectionHtml(filtered, caps) {
      const tabs = this.getSearchTabs();
      const isLandTab = this.state.tab === "land";
      const isHomeTab =
        this.state.tab === "sale" ||
        this.state.tab === "commercial" ||
        this.state.tab === "off-plan";
      const isAllTab = this.state.tab === "all";

      const tabCounts = {
        all: this.listings.length,
        sale: this.listings.filter((l) => l.category !== "land").length,
        land: this.listings.filter((l) => l.category === "land").length,
        commercial: this.listings.filter((l) => l.category === "commercial").length,
        "off-plan": this.listings.filter((l) => l.category === "off-plan").length,
      };

      const dynamicHouseTypes = Array.from(
        new Set([
          "Bungalow",
          "Maisonette",
          "Villa",
          "Townhouse",
          "Apartment",
          ...this.listings.filter((l) => l.category !== "land").map((l) => l.specs?.houseType).filter(Boolean),
        ])
      );

      const dynamicDimensions = Array.from(
        new Set([
          "50x100",
          "100x100",
          "40x80",
          ...this.listings.filter((l) => l.category === "land").map((l) => l.specs?.plotSize).filter(Boolean),
        ])
      );

      const dynamicAcres = Array.from(
        new Set([
          "1/8 Acre",
          "1/4 Acre",
          "1/2 Acre",
          "1 Acre",
          "5 Acres",
          ...this.listings.filter((l) => l.category === "land").map((l) => l.specs?.acres).filter(Boolean),
        ])
      );

      const relevantAmenitiesSource = isLandTab
        ? this.listings.filter((l) => l.category === "land")
        : isHomeTab
          ? this.listings.filter((l) => l.category !== "land")
          : this.listings;

      const baseAmenities = isLandTab
        ? ["Water", "School", "Hospital", "Electricity", "Access Road", "Beaconed"]
        : ["Water", "School", "Hospital", "DSQ", "KPLC Token", "Parking"];

      const dynamicAmenities = Array.from(
        new Set([
          ...baseAmenities,
          ...relevantAmenitiesSource.flatMap((l) => l.amenities || []).filter(Boolean),
        ])
      );

      return `
        <section id="re-listings-section" class="re-section">
          <div class="re-container">
            <div class="re-section-head">
              <div>
                <h2 class="re-section-title">Featured &amp; Available Properties</h2>
                <p class="re-section-sub re-tabular">Showing ${filtered.length} verified listing${filtered.length === 1 ? "" : "s"}</p>
              </div>
              <div style="display:flex;align-items:center;gap:0.6rem">
                <label for="re-sort-select" style="font-size:0.78rem;font-weight:700;color:var(--brand-muted)">Sort:</label>
                <select id="re-sort-select" class="re-select" style="width:auto;padding:0.45rem 0.75rem;font-size:0.8rem">
                  <option value="featured" ${this.state.sort === "featured" ? "selected" : ""}>Featured</option>
                  <option value="newest" ${this.state.sort === "newest" ? "selected" : ""}>Newest</option>
                  <option value="price_asc" ${this.state.sort === "price_asc" ? "selected" : ""}>Price: Low to High</option>
                  <option value="price_desc" ${this.state.sort === "price_desc" ? "selected" : ""}>Price: High to Low</option>
                </select>
              </div>
            </div>

            <div class="re-mode-switcher" id="re-mode-switcher" aria-label="Switch property category filters">
              <div class="re-mode-tabs" role="tablist">
                ${tabs
                  .map(
                    (t) => `
                      <button
                        type="button"
                        role="tab"
                        aria-selected="${this.state.tab === t.id}"
                        data-re-inline-tab="${escapeHtml(t.id)}"
                        class="re-mode-pill ${this.state.tab === t.id ? "is-active" : ""}"
                      >${escapeHtml(t.label)} (${tabCounts[t.id] ?? 0})</button>
                    `
                  )
                  .join("")}
              </div>
              ${
                isLandTab && caps.hasSale
                  ? `<button type="button" data-re-inline-tab="sale" class="re-btn-secondary" style="padding:0.42rem 0.85rem;font-size:0.78rem">Switch to Houses &amp; Apts ⇄</button>`
                  : isHomeTab && caps.hasLand
                    ? `<button type="button" data-re-inline-tab="land" class="re-btn-secondary" style="padding:0.42rem 0.85rem;font-size:0.78rem">Switch to Land &amp; Plots ⇄</button>`
                    : ""
              }
            </div>

            <div class="re-filter-bar">
              <div class="re-filter-pills">
                ${
                  isLandTab
                    ? `
                      <select id="re-filter-plotsize" class="re-select" style="width:auto;padding:0.42rem 0.7rem;font-size:0.8rem" aria-label="Filter by plot dimension">
                        <option value="">Any Plot Dimension</option>
                        ${dynamicDimensions
                          .map((d) => `<option value="${escapeHtml(d)}" ${this.state.plotSizeFilter === d ? "selected" : ""}>${escapeHtml(d)}</option>`)
                          .join("")}
                      </select>
                      <select id="re-filter-acres" class="re-select" style="width:auto;padding:0.42rem 0.7rem;font-size:0.8rem" aria-label="Filter by acres">
                        <option value="">Any Acreage</option>
                        ${dynamicAcres
                          .map((ac) => `<option value="${escapeHtml(ac)}" ${this.state.acresFilter === ac ? "selected" : ""}>${escapeHtml(ac)}</option>`)
                          .join("")}
                      </select>
                      <select id="re-filter-title" class="re-select" style="width:auto;padding:0.42rem 0.7rem;font-size:0.8rem" aria-label="Filter by title status">
                        <option value="">Any Title Status</option>
                        <option value="Ready Title" ${this.state.titleStatusFilter === "Ready Title" ? "selected" : ""}>Ready Title Deed</option>
                        <option value="Freehold" ${this.state.titleStatusFilter === "Freehold" ? "selected" : ""}>Freehold</option>
                        <option value="Leasehold" ${this.state.titleStatusFilter === "Leasehold" ? "selected" : ""}>Leasehold</option>
                        <option value="Mother Title" ${this.state.titleStatusFilter === "Mother Title" ? "selected" : ""}>Mother Title</option>
                      </select>
                      <select id="re-filter-amenity" class="re-select" style="width:auto;padding:0.42rem 0.7rem;font-size:0.8rem" aria-label="Filter by land amenities">
                        <option value="">Any Land Amenity (Water, Schools...)</option>
                        ${dynamicAmenities
                          .map((am) => `<option value="${escapeHtml(am)}" ${this.state.amenityFilter === am ? "selected" : ""}>${escapeHtml(am)}</option>`)
                          .join("")}
                      </select>
                    `
                    : isHomeTab
                      ? `
                        <select id="re-filter-house-type" class="re-select" style="width:auto;padding:0.42rem 0.7rem;font-size:0.8rem" aria-label="Filter by house style">
                          <option value="">All House Styles</option>
                          ${dynamicHouseTypes
                            .map((ht) => `<option value="${escapeHtml(ht)}" ${this.state.houseTypeFilter === ht ? "selected" : ""}>${escapeHtml(ht)}</option>`)
                            .join("")}
                        </select>
                        <select id="re-filter-bedrooms" class="re-select" style="width:auto;padding:0.42rem 0.7rem;font-size:0.8rem" aria-label="Filter by bedrooms">
                          <option value="">Any Bedrooms</option>
                          <option value="1" ${this.state.bedroomsFilter === "1" ? "selected" : ""}>1 Bedroom</option>
                          <option value="2" ${this.state.bedroomsFilter === "2" ? "selected" : ""}>2 Bedrooms</option>
                          <option value="3" ${this.state.bedroomsFilter === "3" ? "selected" : ""}>3 Bedrooms</option>
                          <option value="4" ${this.state.bedroomsFilter === "4" ? "selected" : ""}>4 Bedrooms</option>
                          <option value="5+" ${this.state.bedroomsFilter === "5+" ? "selected" : ""}>5+ Bedrooms</option>
                        </select>
                        <select id="re-filter-amenity" class="re-select" style="width:auto;padding:0.42rem 0.7rem;font-size:0.8rem" aria-label="Filter by house amenities">
                          <option value="">Any Amenity (Water, Schools...)</option>
                          ${dynamicAmenities
                            .map((am) => `<option value="${escapeHtml(am)}" ${this.state.amenityFilter === am ? "selected" : ""}>${escapeHtml(am)}</option>`)
                            .join("")}
                        </select>
                      `
                      : `
                        <select id="re-filter-amenity" class="re-select" style="width:auto;padding:0.42rem 0.7rem;font-size:0.8rem" aria-label="Filter by amenities">
                          <option value="">Any Amenity (Water, Schools...)</option>
                          ${dynamicAmenities
                            .map((am) => `<option value="${escapeHtml(am)}" ${this.state.amenityFilter === am ? "selected" : ""}>${escapeHtml(am)}</option>`)
                            .join("")}
                        </select>
                        <span style="font-size:0.78rem;color:var(--brand-muted);font-weight:600">
                          Select
                          ${caps.hasSale ? `<button type="button" data-re-inline-tab="sale" style="background:none;border:0;padding:0;color:var(--brand-primary);font-weight:800;cursor:pointer;text-decoration:underline">Houses &amp; Apts</button>` : ""}
                          ${caps.hasSale && caps.hasLand ? " or " : ""}
                          ${caps.hasLand ? `<button type="button" data-re-inline-tab="land" style="background:none;border:0;padding:0;color:var(--brand-primary);font-weight:800;cursor:pointer;text-decoration:underline">Land &amp; Plots</button>` : ""}
                          above for dedicated filters
                        </span>
                      `
                }
              </div>
              <button type="button" id="re-reset-filters-btn" class="re-btn-secondary" style="padding:0.42rem 0.8rem;font-size:0.78rem">Reset Filters</button>
            </div>

            ${
              filtered.length > 0
                ? `<div class="re-listings-grid">${filtered.map((item) => this.renderPropertyCardHtml(item)).join("")}</div>`
                : `
                  <div class="re-panel" style="text-align:center;padding:2.5rem 1.25rem">
                    <h3 style="margin:0 0 0.4rem;font-size:1.1rem;font-weight:800">No properties match those exact filters</h3>
                    <p style="margin:0 0 1rem;font-size:0.88rem;color:var(--brand-muted)">Try clearing a filter or tell our team what you are looking for below.</p>
                    <button type="button" id="re-empty-reset-btn" class="re-btn-primary">Show All Properties</button>
                  </div>
                `
            }
          </div>
        </section>
      `;
    }

    renderPropertyCardHtml(item) {
      const imgs = item.media?.images || [];
      const primaryImg = imgs[0] || "";
      const ribbonLabel =
        item.status === "sold"
          ? "Sold"
          : item.status === "reserved"
            ? "Reserved"
            : item.category === "off-plan"
              ? "Off-Plan"
              : item.status === "featured"
                ? "Featured"
                : "For Sale";
      const ribbonClass =
        item.status === "sold"
          ? "is-sold"
          : item.status === "reserved"
            ? "is-reserved"
            : item.status === "featured"
              ? "is-featured"
              : "";

      const specs = [];
      if (item.category === "land") {
        if (item.specs?.plotSize) specs.push(item.specs.plotSize);
        if (item.specs?.acres) specs.push(item.specs.acres);
        if (item.specs?.titleType) specs.push(item.specs.titleType);
        if (item.specs?.zoning) specs.push(item.specs.zoning);
      } else {
        if (item.specs?.houseType) specs.push(item.specs.houseType);
        if (item.specs?.bedrooms !== undefined) {
          specs.push(`${item.specs.bedrooms} Beds`);
        }
        if (item.specs?.bathrooms !== undefined) specs.push(`${item.specs.bathrooms} Baths`);
        if (item.specs?.areaSqm) specs.push(`${item.specs.areaSqm} sqm`);
        else if (item.specs?.plotSize) specs.push(item.specs.plotSize);
        if (item.specs?.parkingSpaces) specs.push(`${item.specs.parkingSpaces} Parking`);
      }

      const locLine = [
        item.location?.town,
        item.location?.landmarkDistance || item.location?.county,
      ]
        .filter(Boolean)
        .join(" — ");

      const waHref = buildWhatsappUrl(
        item.agent?.whatsapp || this.agency.contact.whatsapp || this.agency.contact.phone,
        buildListingWhatsappMessage(this.agency, item)
      );

      return `
        <article class="re-card">
          <div class="re-card-media" data-re-open-detail="${escapeHtml(item.id)}">
            ${primaryImg ? `<img src="${escapeHtml(primaryImg)}" alt="${escapeHtml(item.title)}" loading="lazy" decoding="async" />` : ""}
            <div class="re-card-badges">
              <span class="re-ribbon ${ribbonClass}">${escapeHtml(ribbonLabel)}</span>
              ${imgs.length > 1 ? `<span class="re-photo-count">📷 ${imgs.length}</span>` : ""}
            </div>
            ${item.verificationBadge ? `<span class="re-verify-badge">✓ ${escapeHtml(item.verificationBadge)}</span>` : ""}
          </div>
          <div class="re-card-body">
            <div class="re-card-price-row">
              <span class="re-card-price re-tabular">${escapeHtml(formatKes(item.price?.amount, item.price?.period))}</span>
              ${
                item.price?.installmentPlan?.depositPercent
                  ? `<span class="re-card-deposit-tag">Deposit ${item.price.installmentPlan.depositPercent}%</span>`
                  : ""
              }
            </div>
            <h3 class="re-card-title" data-re-open-detail="${escapeHtml(item.id)}">${escapeHtml(item.title)}</h3>
            <p class="re-card-loc">📍 ${escapeHtml(locLine)}</p>
            ${
              specs.length
                ? `<div class="re-spec-row re-tabular">${specs
                    .slice(0, 4)
                    .map((sp) => `<span class="re-spec-chip">${escapeHtml(sp)}</span>`)
                    .join("")}</div>`
                : ""
            }
            <div class="re-card-actions">
              <button type="button" class="re-btn-primary" data-re-open-detail="${escapeHtml(item.id)}">View Details</button>
              ${
                waHref
                  ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="re-btn-whatsapp" aria-label="Chat on WhatsApp about ${escapeHtml(item.title)}" title="WhatsApp Inquiry">WhatsApp</a>`
                  : `<button type="button" class="re-btn-secondary" data-re-open-visit="${escapeHtml(item.id)}">Inquire</button>`
              }
            </div>
          </div>
        </article>
      `;
    }

    renderLandTimelineHtml() {
      const steps = [
        {
          n: 1,
          title: "Book Free Site Visit",
          body: "Schedule a guided viewing any Wednesday, Saturday, or private appointment to inspect beacons and access roads.",
        },
        {
          n: 2,
          title: "Choose Plot & Verify Title",
          body: "Select your preferred plot number and conduct an official Ardhisasa / Ministry of Lands title deed search.",
        },
        {
          n: 3,
          title: "Pay Deposit or Cash",
          body: "Sign the letter of offer and sale agreement, then pay via cash or flexible monthly installments.",
        },
        {
          n: 4,
          title: "Title Deed Transfer",
          body: "Upon completion, we process land control board consent, stamp duty, and hand over your registered title deed.",
        },
      ];
      return `
        <section class="re-section re-timeline" aria-labelledby="re-land-process-title">
          <div class="re-container">
            <div class="re-section-head">
              <div>
                <h2 id="re-land-process-title" class="re-section-title">How to Buy Land With Us</h2>
                <p class="re-section-sub">A transparent 4-step legal acquisition process from viewing to title handover.</p>
              </div>
              <button type="button" class="re-btn-primary" data-re-open-visit="">Book Free Site Visit</button>
            </div>
            <div class="re-steps-grid">
              ${steps
                .map(
                  (s) => `
                  <div class="re-step-card">
                    <span class="re-step-num">${s.n}</span>
                    <h3>${escapeHtml(s.title)}</h3>
                    <p>${escapeHtml(s.body)}</p>
                  </div>`
                )
                .join("")}
            </div>
          </div>
        </section>
      `;
    }

    renderAboutAndLeadSectionHtml(caps) {
      const office = this.agency.contact?.offices?.[0];
      const testimonials = this.agency.testimonials || [];
      const propOptions = [
        ...(caps.hasHouses ? ["Maisonette / Bungalow / Villa"] : []),
        ...(caps.hasApartments ? ["Apartment / Penthouse For Sale"] : []),
        ...(caps.hasLand ? ["50x100 Plot / Acreage"] : []),
        ...(caps.hasCommercial ? ["Commercial Office / Shop / Godown"] : []),
        ...(caps.hasOffPlan ? ["Off-Plan Development"] : []),
      ];

      return `
        <section class="re-section">
          <div class="re-container">
            <div class="re-two-col">
              <div class="re-panel">
                <h2 class="re-section-title" style="font-size:1.35rem">About ${escapeHtml(this.agency.name)}</h2>
                <p style="margin:0.65rem 0 1rem;font-size:0.9rem;color:var(--brand-muted)">${escapeHtml(this.agency.description || "")}</p>
                <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0.75rem;margin-bottom:1rem">
                  <div class="re-step-card" style="padding:0.85rem">
                    <strong class="re-tabular" style="font-size:1.25rem;color:var(--brand-primary);display:block">${this.agency.stats.yearsExperience}+</strong>
                    <span style="font-size:0.75rem;color:var(--brand-muted);font-weight:700">Years Experience</span>
                  </div>
                  <div class="re-step-card" style="padding:0.85rem">
                    <strong class="re-tabular" style="font-size:1.25rem;color:var(--brand-primary);display:block">${this.agency.stats.propertiesSold}+</strong>
                    <span style="font-size:0.75rem;color:var(--brand-muted);font-weight:700">Properties Sold</span>
                  </div>
                  <div class="re-step-card" style="padding:0.85rem">
                    <strong class="re-tabular" style="font-size:1.25rem;color:var(--brand-primary);display:block">${this.agency.stats.happyClients}+</strong>
                    <span style="font-size:0.75rem;color:var(--brand-muted);font-weight:700">Happy Clients</span>
                  </div>
                </div>
                ${
                  office
                    ? `
                    <div style="font-size:0.84rem;color:var(--brand-ink);background:#f8fafc;border:1px solid var(--brand-border);border-radius:0.75rem;padding:0.85rem">
                      <strong>📍 ${escapeHtml(office.name)}</strong><br/>
                      <span>${escapeHtml(office.address)}</span><br/>
                      ${office.hours ? `<span style="color:var(--brand-muted)">🕒 ${escapeHtml(office.hours)}</span>` : ""}
                    </div>
                  `
                    : ""
                }
              </div>

              <div class="re-panel">
                <h2 class="re-section-title" style="font-size:1.35rem">Can't Find What You're Looking For?</h2>
                <p style="margin:0.35rem 0 1rem;font-size:0.84rem;color:var(--brand-muted)">Share your budget and preferred estate — our advisors will match off-market listings for you.</p>
                <form id="re-lead-capture-form" style="display:grid;gap:0.75rem">
                  <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.65rem">
                    <div class="re-field">
                      <label for="re-lead-name">Your Name *</label>
                      <input id="re-lead-name" required class="re-input" placeholder="e.g. David Kamau" />
                    </div>
                    <div class="re-field">
                      <label for="re-lead-phone">Phone / WhatsApp *</label>
                      <input id="re-lead-phone" type="tel" required class="re-input" placeholder="07XX XXX XXX" />
                    </div>
                  </div>
                  <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.65rem">
                    <div class="re-field">
                      <label for="re-lead-location">Preferred Location *</label>
                      <input id="re-lead-location" required class="re-input" placeholder="e.g. Ruiru, Kilimani, Kitengela" />
                    </div>
                    <div class="re-field">
                      <label for="re-lead-budget">Budget (KES)</label>
                      <input id="re-lead-budget" type="number" min="0" class="re-input re-tabular" placeholder="e.g. 2,500,000" />
                    </div>
                  </div>
                  <div class="re-field">
                    <label for="re-lead-type">Property Type</label>
                    <select id="re-lead-type" class="re-select">
                      ${propOptions.map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join("")}
                    </select>
                  </div>
                  <div id="re-lead-feedback" style="display:none;font-size:0.8rem;font-weight:700;padding:0.55rem 0.75rem;border-radius:0.6rem"></div>
                  <button type="submit" class="re-btn-primary">Send My Property Request</button>
                </form>
              </div>
            </div>

            ${
              testimonials.length > 0
                ? `
                <div style="margin-top:2rem">
                  <h3 class="re-section-title" style="font-size:1.2rem">Verified Homeowner &amp; Investor Stories</h3>
                  <div class="re-testimonials-grid">
                    ${testimonials
                      .map(
                        (t) => `
                        <blockquote class="re-quote-card" style="margin:0">
                          <p style="margin:0 0 0.75rem;font-size:0.86rem;color:var(--brand-ink)">“${escapeHtml(t.quote)}”</p>
                          <footer style="font-size:0.78rem;color:var(--brand-muted)">
                            <strong style="color:var(--brand-ink);display:block">${escapeHtml(t.clientName)}</strong>
                            <span>${escapeHtml(t.propertyBought || "")}${t.location ? ` • ${escapeHtml(t.location)}` : ""}</span>
                          </footer>
                        </blockquote>`
                      )
                      .join("")}
                  </div>
                </div>
              `
                : ""
            }
          </div>
        </section>
      `;
    }

    renderFooterHtml(tabs, locations) {
      const colorOptions = global.Store254RealEstateTheme?.COLOR_OPTIONS || [];
      const activeHex = String(this.agency.theme?.primary || "#16805a").toLowerCase();

      return `
        <footer class="re-footer">
          <div class="re-container">
            <div class="re-footer-grid">
              <div>
                <h3 style="margin:0 0 0.5rem;font-size:1.1rem;font-weight:800;color:#ffffff">${escapeHtml(this.agency.name)}</h3>
                <p style="margin:0 0 0.9rem;font-size:0.82rem;color:#94a3b8;max-width:24rem">${escapeHtml(this.agency.description || this.agency.tagline)}</p>
                <div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center">
                  <span style="display:inline-flex;align-items:center;gap:0.4rem;font-size:0.75rem;font-weight:700;padding:0.32rem 0.75rem;border-radius:9999px;background:rgba(255,255,255,0.08);color:#cbd5e1">
                    Powered by Store254
                  </span>
                  ${
                    !this.isPreview
                      ? `<a href="/admin.html" style="display:inline-flex;align-items:center;gap:0.35rem;font-size:0.75rem;font-weight:700;padding:0.32rem 0.75rem;border-radius:9999px;background:rgba(255,255,255,0.12);color:#ffffff;text-decoration:none">Store Admin ↗</a>`
                      : ""
                  }
                </div>
              </div>
              <div>
                <h4 style="margin:0 0 0.65rem;font-size:0.82rem;text-transform:uppercase;letter-spacing:0.05em;color:#ffffff">Categories</h4>
                <ul style="list-style:none;padding:0;margin:0;display:grid;gap:0.4rem;font-size:0.82rem">
                  ${tabs
                    .map(
                      (t) =>
                        `<li><button type="button" data-re-tab="${escapeHtml(t.id)}" style="background:none;border:0;padding:0;color:#cbd5e1;cursor:pointer;font:inherit">${escapeHtml(t.label)}</button></li>`
                    )
                    .join("")}
                </ul>
              </div>
              <div>
                <h4 style="margin:0 0 0.65rem;font-size:0.82rem;text-transform:uppercase;letter-spacing:0.05em;color:#ffffff">Popular Locations</h4>
                <ul style="list-style:none;padding:0;margin:0;display:grid;gap:0.4rem;font-size:0.82rem">
                  ${locations
                    .slice(0, 6)
                    .map(
                      (loc) =>
                        `<li><button type="button" data-re-loc-pick="${escapeHtml(loc)}" style="background:none;border:0;padding:0;color:#cbd5e1;cursor:pointer;font:inherit">${escapeHtml(loc)}</button></li>`
                    )
                    .join("")}
                </ul>
              </div>
              <div>
                <h4 style="margin:0 0 0.65rem;font-size:0.82rem;text-transform:uppercase;letter-spacing:0.05em;color:#ffffff">Contact</h4>
                <div style="display:grid;gap:0.4rem;font-size:0.82rem;color:#cbd5e1">
                  ${this.agency.contact.phone ? `<span>📞 ${escapeHtml(this.agency.contact.phone)}</span>` : ""}
                  ${this.agency.contact.email ? `<span>✉️ ${escapeHtml(this.agency.contact.email)}</span>` : ""}
                  ${this.agency.contact.offices?.[0]?.address ? `<span>📍 ${escapeHtml(this.agency.contact.offices[0].address)}</span>` : ""}
                </div>
                ${
                  this.isPreview && colorOptions.length
                    ? `
                    <div style="margin-top:0.9rem">
                      <span style="display:block;font-size:0.72rem;color:#94a3b8;margin-bottom:0.35rem">Colour Options</span>
                      <div class="re-color-swatch-row">
                        ${colorOptions
                          .map(
                            (c) =>
                              `<button type="button" class="re-color-dot ${c.hex.toLowerCase() === activeHex ? "is-active" : ""}" style="background:${escapeHtml(c.hex)}" title="${escapeHtml(c.label)}" aria-label="${escapeHtml(c.label)}" data-re-color="${escapeHtml(c.hex)}"></button>`
                          )
                          .join("")}
                      </div>
                    </div>`
                    : ""
                }
              </div>
            </div>
          </div>
        </footer>
      `;
    }

    renderMobileBottomBar(waGeneral, telHref) {
      return `
        <div class="re-mobile-action-bar" aria-label="Quick property actions">
          ${
            telHref
              ? `<a href="${escapeHtml(telHref)}" class="re-btn-secondary" style="padding:0.55rem 0.75rem">📞 Call</a>`
              : `<button type="button" class="re-btn-secondary" data-re-open-visit="" style="padding:0.55rem 0.75rem">📞 Contact</button>`
          }
          ${
            waGeneral
              ? `<a href="${escapeHtml(waGeneral)}" target="_blank" rel="noopener noreferrer" class="re-btn-whatsapp" style="padding:0.55rem 0.8rem">WhatsApp</a>`
              : ""
          }
          <button type="button" class="re-btn-primary" data-re-open-visit="">Book Site Visit</button>
        </div>
      `;
    }

    renderModalsShell() {
      return `
        <div id="re-detail-modal" class="re-modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="re-detail-title">
          <div class="re-modal-panel" id="re-detail-panel"></div>
        </div>
        <div id="re-visit-modal" class="re-modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="re-visit-title">
          <div class="re-modal-panel is-narrow" id="re-visit-panel"></div>
        </div>
        <div id="re-lightbox" class="re-lightbox hidden" role="dialog" aria-modal="true" aria-label="Property image zoom">
          <button type="button" id="re-lightbox-close" style="position:absolute;top:1rem;right:1rem;background:#fff;border:0;border-radius:9999px;width:2.5rem;height:2.5rem;font-weight:800;cursor:pointer">✕</button>
          <img id="re-lightbox-img" src="" alt="Property photo zoom" />
        </div>
      `;
    }

    openPropertyDetail(listingId) {
      const item = this.listings.find((l) => l.id === listingId || l.slug === listingId);
      if (!item) return;
      this.state.activeListingId = item.id;
      this.state.galleryIndex = 0;
      this.state.detailTab = "photos";
      this.state.calcMonths = item.price?.installmentPlan?.months || 12;
      this.state.calcDepositPct = item.price?.installmentPlan?.depositPercent || 30;
      this.renderDetailModalContent(item);
      this.mountEl.querySelector("#re-detail-modal")?.classList.remove("hidden");
      updateSeoAndOpenGraph(this.agency, item);
    }

    renderDetailModalContent(item) {
      const panel = this.mountEl.querySelector("#re-detail-panel");
      if (!panel) return;
      const imgs = item.media?.images || [];
      const activeImg = imgs[this.state.galleryIndex] || imgs[0] || "";
      const waHref = buildWhatsappUrl(
        item.agent?.whatsapp || this.agency.contact.whatsapp || this.agency.contact.phone,
        buildListingWhatsappMessage(this.agency, item)
      );
      const agentPhone = item.agent?.phone || this.agency.contact.phone || "";
      const hasVideo = Boolean(item.media?.videoUrl);
      const hasCoords = Boolean(item.location?.coordinates?.lat && item.location?.coordinates?.lng);

      const cashPrice = Number(item.price?.amount || 0);
      const instTotal = Number(item.price?.installmentPlan?.totalInstallmentPrice || cashPrice);
      const depPct = Number(this.state.calcDepositPct || 30);
      const months = Number(this.state.calcMonths || 12);
      const depositAmt = Math.round((instTotal * depPct) / 100);
      const monthlyAmt = months > 0 ? Math.round((instTotal - depositAmt) / months) : 0;

      panel.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:1rem 1.4rem;border-bottom:1px solid var(--brand-border)">
          <div style="min-width:0">
            <span style="font-size:0.74rem;font-weight:800;color:var(--brand-primary);text-transform:uppercase">${escapeHtml(item.category)} • ${escapeHtml(item.transactionType)}</span>
            <h2 id="re-detail-title" style="margin:0.15rem 0 0;font-size:1.15rem;font-weight:800">${escapeHtml(item.title)}</h2>
          </div>
          <button type="button" id="re-detail-close" style="border:0;background:#f1f5f9;width:2.2rem;height:2.2rem;border-radius:9999px;font-weight:800;cursor:pointer" aria-label="Close">✕</button>
        </div>

        <div class="re-detail-grid">
          <div>
            <div style="display:flex;gap:0.45rem;margin-bottom:0.75rem;flex-wrap:wrap">
              <button type="button" class="re-search-tab ${this.state.detailTab === "photos" ? "is-active" : ""}" data-re-detail-tab="photos">Photos (${imgs.length})</button>
              ${hasVideo ? `<button type="button" class="re-search-tab ${this.state.detailTab === "video" ? "is-active" : ""}" data-re-detail-tab="video">Video Tour</button>` : ""}
              <button type="button" class="re-search-tab ${this.state.detailTab === "map" ? "is-active" : ""}" data-re-detail-tab="map">Location Pin</button>
            </div>

            ${
              this.state.detailTab === "video" && hasVideo
                ? `
                  <div class="re-panel" style="text-align:center;padding:2.25rem 1rem">
                    <p style="margin:0 0 0.75rem;font-weight:700">Video Property Tour Available</p>
                    <a href="${escapeHtml(item.media.videoUrl)}" target="_blank" rel="noopener noreferrer" class="re-btn-primary">Watch Video Tour ↗</a>
                  </div>
                `
                : this.state.detailTab === "map"
                  ? `
                    <div class="re-panel" style="padding:1.25rem">
                      <p style="margin:0 0 0.4rem;font-weight:800">📍 ${escapeHtml(item.location.town)}, ${escapeHtml(item.location.county)}</p>
                      ${item.location.landmarkDistance ? `<p style="margin:0 0 0.75rem;font-size:0.86rem;color:var(--brand-muted)">${escapeHtml(item.location.landmarkDistance)}</p>` : ""}
                      ${
                        hasCoords
                          ? `<a href="https://www.google.com/maps/search/?api=1&query=${item.location.coordinates.lat},${item.location.coordinates.lng}" target="_blank" rel="noopener noreferrer" class="re-btn-secondary">Open Pin in Google Maps (${item.location.coordinates.lat.toFixed(4)}, ${item.location.coordinates.lng.toFixed(4)}) ↗</a>`
                          : `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${item.location.town} ${item.location.county} Kenya`)}" target="_blank" rel="noopener noreferrer" class="re-btn-secondary">View Area on Google Maps ↗</a>`
                      }
                    </div>
                  `
                  : `
                    <div class="re-gallery-stage">
                      ${activeImg ? `<img id="re-detail-main-img" src="${escapeHtml(activeImg)}" alt="${escapeHtml(item.title)}" style="cursor:zoom-in" />` : ""}
                      ${imgs.length > 1 ? `<button type="button" class="re-gallery-nav prev" id="re-gal-prev">‹</button><button type="button" class="re-gallery-nav next" id="re-gal-next">›</button>` : ""}
                    </div>
                  `
            }

            <div style="margin-top:1.1rem">
              <h3 style="margin:0 0 0.4rem;font-size:1rem;font-weight:800">Overview</h3>
              <p style="margin:0;font-size:0.9rem;color:var(--brand-muted)">${escapeHtml(item.description)}</p>
            </div>

            ${
              item.amenities?.length
                ? `
                  <div style="margin-top:1.15rem">
                    <h3 style="margin:0 0 0.55rem;font-size:1rem;font-weight:800">Key Features &amp; Amenities</h3>
                    <div class="re-amenities-grid">
                      ${item.amenities.map((am) => `<div class="re-amenity-pill">✓ ${escapeHtml(am)}</div>`).join("")}
                    </div>
                  </div>
                `
                : ""
            }

            ${
              cashPrice > 0
                ? `
                    <div class="re-calc-box">
                      <h3 style="margin:0 0 0.45rem;font-size:0.95rem;font-weight:800">Payment Plan &amp; Installment Calculator</h3>
                      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.65rem;margin-bottom:0.65rem">
                        <div class="re-field">
                          <label for="re-calc-dep">Deposit %</label>
                          <select id="re-calc-dep" class="re-select">
                            ${[20, 25, 30, 40, 50]
                              .map((p) => `<option value="${p}" ${depPct === p ? "selected" : ""}>${p}% Deposit</option>`)
                              .join("")}
                          </select>
                        </div>
                        <div class="re-field">
                          <label for="re-calc-months">Duration</label>
                          <select id="re-calc-months" class="re-select">
                            ${[3, 6, 12, 18, 24]
                              .map((m) => `<option value="${m}" ${months === m ? "selected" : ""}>${m} Months</option>`)
                              .join("")}
                          </select>
                        </div>
                      </div>
                      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0.6rem;font-size:0.84rem" class="re-tabular">
                        <div><span style="display:block;color:var(--brand-muted);font-size:0.74rem">Cash Price</span><strong>${escapeHtml(formatKes(cashPrice))}</strong></div>
                        <div><span style="display:block;color:var(--brand-muted);font-size:0.74rem">Deposit (${depPct}%)</span><strong>${escapeHtml(formatKes(depositAmt))}</strong></div>
                        <div><span style="display:block;color:var(--brand-muted);font-size:0.74rem">Monthly (${months}x)</span><strong>${escapeHtml(formatKes(monthlyAmt))}</strong></div>
                      </div>
                    </div>
                  `
                : ""
            }

            ${
              item.media?.brochureUrl || item.media?.floorPlanUrl
                ? `
                  <div style="display:flex;gap:0.6rem;flex-wrap:wrap;margin-top:1rem">
                    ${item.media.brochureUrl ? `<a href="${escapeHtml(item.media.brochureUrl)}" class="re-btn-secondary">📄 Download Brochure / Map</a>` : ""}
                    ${item.media.floorPlanUrl ? `<a href="${escapeHtml(item.media.floorPlanUrl)}" class="re-btn-secondary">📐 View Floor Plan</a>` : ""}
                  </div>
                `
                : ""
            }
          </div>

          <div>
            <div class="re-sticky-card">
              <div style="font-size:0.74rem;font-weight:800;color:var(--brand-muted);text-transform:uppercase">Listing Price</div>
              <div class="re-tabular" style="font-size:1.55rem;font-weight:800;color:var(--brand-primary);margin:0.15rem 0 0.75rem">${escapeHtml(formatKes(item.price.amount, item.price.period))}</div>
              <div style="font-size:0.84rem;color:var(--brand-muted);margin-bottom:1rem">
                📍 ${escapeHtml([item.location.estate, item.location.town, item.location.county].filter(Boolean).join(", "))}
              </div>

              <div style="border-top:1px solid var(--brand-border);padding-top:0.85rem;margin-bottom:1rem">
                <div style="font-size:0.75rem;color:var(--brand-muted)">Assigned Property Advisor</div>
                <strong style="font-size:0.92rem">${escapeHtml(item.agent?.name || this.agency.name)}</strong>
              </div>

              <div style="display:grid;gap:0.55rem">
                <button type="button" class="re-btn-primary" data-re-open-visit="${escapeHtml(item.id)}">📅 Book a Site Visit</button>
                ${
                  waHref
                    ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="re-btn-whatsapp">💬 Chat on WhatsApp</a>`
                    : ""
                }
                ${
                  agentPhone
                    ? `<a href="tel:${escapeHtml(agentPhone)}" class="re-btn-secondary">📞 Call ${escapeHtml(agentPhone)}</a>`
                    : ""
                }
              </div>
            </div>
          </div>
        </div>
      `;

      panel.querySelector("#re-detail-close")?.addEventListener("click", () => {
        this.mountEl.querySelector("#re-detail-modal")?.classList.add("hidden");
        updateSeoAndOpenGraph(this.agency, null);
      });
      panel.querySelectorAll("[data-re-detail-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.detailTab = btn.dataset.reDetailTab;
          this.renderDetailModalContent(item);
        });
      });
      panel.querySelector("#re-gal-prev")?.addEventListener("click", () => {
        this.state.galleryIndex = (this.state.galleryIndex - 1 + imgs.length) % imgs.length;
        this.renderDetailModalContent(item);
      });
      panel.querySelector("#re-gal-next")?.addEventListener("click", () => {
        this.state.galleryIndex = (this.state.galleryIndex + 1) % imgs.length;
        this.renderDetailModalContent(item);
      });
      panel.querySelector("#re-detail-main-img")?.addEventListener("click", () => {
        const lb = this.mountEl.querySelector("#re-lightbox");
        const lbImg = this.mountEl.querySelector("#re-lightbox-img");
        if (lb && lbImg && activeImg) {
          lbImg.src = activeImg;
          lb.classList.remove("hidden");
        }
      });
      panel.querySelector("#re-calc-dep")?.addEventListener("change", (ev) => {
        this.state.calcDepositPct = Number(ev.target.value) || 30;
        this.renderDetailModalContent(item);
      });
      panel.querySelector("#re-calc-months")?.addEventListener("change", (ev) => {
        this.state.calcMonths = Number(ev.target.value) || 12;
        this.renderDetailModalContent(item);
      });
      panel.querySelectorAll("[data-re-open-visit]").forEach((btn) => {
        btn.addEventListener("click", () => this.openSiteVisitModal(btn.dataset.reOpenVisit));
      });
    }

    openSiteVisitModal(listingId) {
      const item = listingId ? this.listings.find((l) => l.id === listingId) : null;
      const panel = this.mountEl.querySelector("#re-visit-panel");
      if (!panel) return;

      const defaultDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
      panel.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:1rem 1.35rem;border-bottom:1px solid var(--brand-border)">
          <div>
            <h2 id="re-visit-title" style="margin:0;font-size:1.1rem;font-weight:800">Book a Free Site Visit</h2>
            <p style="margin:0.15rem 0 0;font-size:0.8rem;color:var(--brand-muted)">${escapeHtml(item ? item.title : `Guided viewing with ${this.agency.name}`)}</p>
          </div>
          <button type="button" id="re-visit-close" style="border:0;background:#f1f5f9;width:2.1rem;height:2.1rem;border-radius:9999px;font-weight:800;cursor:pointer" aria-label="Close">✕</button>
        </div>
        <form id="re-visit-form" style="padding:1.25rem 1.35rem;display:grid;gap:0.75rem">
          <div class="re-field">
            <label for="re-visit-name">Full Name *</label>
            <input id="re-visit-name" required class="re-input" placeholder="e.g. Jane Wanjiru" />
          </div>
          <div class="re-field">
            <label for="re-visit-phone">Phone / WhatsApp *</label>
            <input id="re-visit-phone" type="tel" required class="re-input" placeholder="07XX XXX XXX" />
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.65rem">
            <div class="re-field">
              <label for="re-visit-date">Preferred Date *</label>
              <input id="re-visit-date" type="date" required class="re-input" value="${defaultDate}" />
            </div>
            <div class="re-field">
              <label for="re-visit-time">Preferred Time</label>
              <select id="re-visit-time" class="re-select">
                <option value="09:30 AM">09:30 AM (Morning Trip)</option>
                <option value="11:30 AM">11:30 AM</option>
                <option value="02:00 PM">02:00 PM (Afternoon)</option>
              </select>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:0.65rem">
            <div class="re-field">
              <label for="re-visit-guests">Guests</label>
              <input id="re-visit-guests" type="number" min="1" max="12" value="1" class="re-input re-tabular" />
            </div>
            <div class="re-field">
              <label for="re-visit-pickup">Pickup Point (Optional)</label>
              <input id="re-visit-pickup" class="re-input" placeholder="e.g. CBD Kencom / Westlands / Self-drive" />
            </div>
          </div>
          <div id="re-visit-feedback" style="display:none;font-size:0.8rem;font-weight:700;padding:0.55rem 0.75rem;border-radius:0.6rem"></div>
          <button type="submit" class="re-btn-primary">Confirm Site Visit Booking</button>
        </form>
      `;

      this.mountEl.querySelector("#re-visit-modal")?.classList.remove("hidden");
      panel.querySelector("#re-visit-close")?.addEventListener("click", () => {
        this.mountEl.querySelector("#re-visit-modal")?.classList.add("hidden");
      });
      panel.querySelector("#re-visit-form")?.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fb = panel.querySelector("#re-visit-feedback");
        const payload = {
          itemId: item && !String(item.id).startsWith("prop-") ? item.id : undefined,
          itemTitle: item?.title || undefined,
          inquiryType: "SITE_VISIT",
          customerName: panel.querySelector("#re-visit-name")?.value.trim(),
          customerPhone: panel.querySelector("#re-visit-phone")?.value.trim(),
          preferredDate: panel.querySelector("#re-visit-date")?.value,
          preferredTime: panel.querySelector("#re-visit-time")?.value,
          guestsCount: Number(panel.querySelector("#re-visit-guests")?.value) || 1,
          pickupPoint: panel.querySelector("#re-visit-pickup")?.value.trim() || undefined,
        };
        const result = await this.submitInquiry(payload);
        if (fb) {
          fb.style.display = "block";
          fb.style.background = result.ok ? "#ecfdf5" : "#fef2f2";
          fb.style.color = result.ok ? "#065f46" : "#991b1b";
          fb.textContent = result.message;
        }
        if (result.ok) {
          panel.querySelector("#re-visit-form")?.reset();
        }
      });
    }

    async submitInquiry(payload) {
      if (typeof this.apiSubmitInquiry === "function") {
        return this.apiSubmitInquiry(payload);
      }
      return {
        ok: true,
        message: "Request recorded (preview mode). Connect your Store254 storefront to save live leads.",
      };
    }

    bindEvents() {
      const switchTab = (nextTab, shouldScroll) => {
        this.state.tab = nextTab;
        if (nextTab === "land") {
          this.state.houseTypeFilter = "";
          this.state.bedroomsFilter = "";
        } else if (nextTab !== "all") {
          this.state.plotSizeFilter = "";
          this.state.acresFilter = "";
          this.state.titleStatusFilter = "";
        }
        this.render();
        if (shouldScroll) {
          this.mountEl.querySelector("#re-listings-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      };

      this.mountEl.querySelectorAll("[data-re-tab]").forEach((btn) => {
        btn.addEventListener("click", () => switchTab(btn.dataset.reTab, true));
      });

      this.mountEl.querySelectorAll("[data-re-inline-tab]").forEach((btn) => {
        btn.addEventListener("click", () => switchTab(btn.dataset.reInlineTab, false));
      });

      this.mountEl.querySelector("#re-hero-search-form")?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        this.state.locationQuery = this.mountEl.querySelector("#re-loc-input")?.value || "";
        this.state.minPrice = this.mountEl.querySelector("#re-min-price")?.value || "";
        this.state.maxPrice = this.mountEl.querySelector("#re-max-price")?.value || "";
        this.render();
        this.mountEl.querySelector("#re-listings-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });

      this.mountEl.querySelector("#re-sort-select")?.addEventListener("change", (ev) => {
        this.state.sort = ev.target.value;
        this.render();
      });

      this.mountEl.querySelector("#re-filter-house-type")?.addEventListener("change", (ev) => {
        this.state.houseTypeFilter = ev.target.value;
        this.render();
      });

      this.mountEl.querySelector("#re-filter-bedrooms")?.addEventListener("change", (ev) => {
        this.state.bedroomsFilter = ev.target.value;
        this.render();
      });

      this.mountEl.querySelector("#re-filter-plotsize")?.addEventListener("change", (ev) => {
        this.state.plotSizeFilter = ev.target.value;
        this.render();
      });

      this.mountEl.querySelector("#re-filter-acres")?.addEventListener("change", (ev) => {
        this.state.acresFilter = ev.target.value;
        this.render();
      });

      this.mountEl.querySelector("#re-filter-title")?.addEventListener("change", (ev) => {
        this.state.titleStatusFilter = ev.target.value;
        this.render();
      });

      this.mountEl.querySelector("#re-filter-amenity")?.addEventListener("change", (ev) => {
        this.state.amenityFilter = ev.target.value;
        this.render();
      });

      const resetAll = () => {
        this.state.tab = "all";
        this.state.locationQuery = "";
        this.state.categoryFilter = "";
        this.state.houseTypeFilter = "";
        this.state.bedroomsFilter = "";
        this.state.plotSizeFilter = "";
        this.state.acresFilter = "";
        this.state.titleStatusFilter = "";
        this.state.amenityFilter = "";
        this.state.minPrice = "";
        this.state.maxPrice = "";
        this.render();
      };
      this.mountEl.querySelector("#re-reset-filters-btn")?.addEventListener("click", resetAll);
      this.mountEl.querySelector("#re-empty-reset-btn")?.addEventListener("click", resetAll);

      this.mountEl.querySelectorAll("[data-re-open-detail]").forEach((el) => {
        el.addEventListener("click", () => this.openPropertyDetail(el.dataset.reOpenDetail));
      });

      this.mountEl.querySelectorAll("[data-re-open-visit]").forEach((el) => {
        el.addEventListener("click", () => this.openSiteVisitModal(el.dataset.reOpenVisit));
      });

      this.mountEl.querySelectorAll("[data-re-loc-pick]").forEach((el) => {
        el.addEventListener("click", () => {
          this.state.locationQuery = el.dataset.reLocPick;
          this.render();
          this.mountEl.querySelector("#re-listings-section")?.scrollIntoView({ behavior: "smooth" });
        });
      });

      this.mountEl.querySelectorAll("[data-re-color]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const hex = btn.dataset.reColor;
          this.agency.theme.primary = hex;
          if (this.onColorChange) this.onColorChange(hex);
          this.render();
        });
      });

      this.mountEl.querySelector("#re-lead-capture-form")?.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const form = ev.target;
        const fb = form.querySelector("#re-lead-feedback");
        const payload = {
          inquiryType: "LEAD_REQUEST",
          customerName: form.querySelector("#re-lead-name")?.value.trim(),
          customerPhone: form.querySelector("#re-lead-phone")?.value.trim(),
          preferredLocation: form.querySelector("#re-lead-location")?.value.trim(),
          budgetKes: Number(form.querySelector("#re-lead-budget")?.value) || undefined,
          propertyType: form.querySelector("#re-lead-type")?.value,
        };
        const result = await this.submitInquiry(payload);
        if (fb) {
          fb.style.display = "block";
          fb.style.background = result.ok ? "#ecfdf5" : "#fef2f2";
          fb.style.color = result.ok ? "#065f46" : "#991b1b";
          fb.textContent = result.message;
        }
        if (result.ok) form.reset();
      });

      this.mountEl.querySelector("#re-lightbox-close")?.addEventListener("click", () => {
        this.mountEl.querySelector("#re-lightbox")?.classList.add("hidden");
      });
      this.mountEl.querySelector("#re-lightbox")?.addEventListener("click", (ev) => {
        if (ev.target === ev.currentTarget) ev.currentTarget.classList.add("hidden");
      });
      this.mountEl.querySelector("#re-detail-modal")?.addEventListener("click", (ev) => {
        if (ev.target === ev.currentTarget) {
          ev.currentTarget.classList.add("hidden");
          updateSeoAndOpenGraph(this.agency, null);
        }
      });
      this.mountEl.querySelector("#re-visit-modal")?.addEventListener("click", (ev) => {
        if (ev.target === ev.currentTarget) ev.currentTarget.classList.add("hidden");
      });
    }
  }

  global.Store254RealEstateApp = RealEstateStorefrontApp;
})(typeof window !== "undefined" ? window : globalThis);
