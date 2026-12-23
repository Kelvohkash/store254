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

  function normalizeSizeForMatch(raw) {
    return String(raw || "")
      .toLowerCase()
      .replace(/[*×]/g, "x")
      .replace(/\s*x\s*/g, "x")
      .replace(/\bacres\b/g, "acre")
      .replace(/\b0\.5\b/g, "1/2")
      .replace(/\b0\.25\b/g, "1/4")
      .replace(/\b0\.125\b/g, "1/8")
      .replace(/\b0\.75\b/g, "3/4")
      .replace(/\s+/g, "");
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

      const initialTabs = this.getSearchTabs();
      this.state = {
        tab: initialTabs[0]?.id || "sale", // sale | land | commercial | off-plan (never "both")
        locationQuery: "",
        categoryFilter: "",
        houseTypeFilter: "",
        bedroomsFilter: "",
        sizeFilter: "",
        amenityFilter: "",
        minPrice: "",
        maxPrice: "",
        sort: "featured",
        activeListingId: null,
        galleryIndex: 0,
        detailTab: "photos", // photos | video | map
        pastHero: false,
      };
      this._onWindowScroll = null;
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
      const tabs = [];
      if (caps.hasSale) tabs.push({ id: "sale", label: "Houses & Apartments" });
      if (caps.hasLand) tabs.push({ id: "land", label: "Land & Plots" });
      if (caps.hasCommercial) tabs.push({ id: "commercial", label: "Commercial" });
      if (caps.hasOffPlan) tabs.push({ id: "off-plan", label: "Projects" });
      if (tabs.length === 0) tabs.push({ id: "sale", label: "Houses & Apartments" });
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

        if (s.sizeFilter) {
          const wantSize = normalizeSizeForMatch(s.sizeFilter);
          const haveSize = normalizeSizeForMatch(
            `${item.specs?.plotSize || ""} ${item.specs?.acres || ""} ${item.title || ""}`
          );
          if (wantSize && !haveSize.includes(wantSize)) return false;
        }

        if (s.amenityFilter) {
          const wantAm = s.amenityFilter.toLowerCase().trim();
          const amText = `${(item.amenities || []).join(" ")} ${item.verificationBadge || ""} ${item.specs?.titleType || ""} ${item.description || ""} ${item.location?.landmarkDistance || ""}`.toLowerCase();
          if (wantAm === "close to school" || wantAm === "near schools") {
            if (!amText.includes("school")) return false;
          } else if (!amText.includes(wantAm)) {
            return false;
          }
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
      if (!tabs.some((t) => t.id === this.state.tab)) {
        this.state.tab = tabs[0]?.id || "sale";
      }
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
        ${this.renderAboutAndLeadSectionHtml()}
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
        <header class="re-header ${this.state.pastHero ? "is-past-hero" : ""}">
          <div class="re-container re-header-inner">
            <a href="#re-top" class="re-brand-link">
              <span class="re-brand-logo">${logoInner}</span>
              <span style="min-width:0">
                <span class="re-brand-name" style="display:block">${escapeHtml(this.agency.name)}</span>
                <span class="re-brand-sub" style="display:block">${escapeHtml(this.agency.contact?.offices?.[0]?.address || "Verified Kenyan Properties")}</span>
              </span>
            </a>

            <div id="re-header-switcher" class="re-header-switcher ${this.state.pastHero ? "is-visible" : ""}">
              <span class="re-switcher-prompt">Select to browse:</span>
              <nav class="re-nav-links" aria-label="Switch property category">
                ${tabs
                  .map(
                    (t) =>
                      `<button type="button" class="re-nav-btn ${this.state.tab === t.id ? "is-active" : ""}" data-re-tab="${escapeHtml(t.id)}">${escapeHtml(t.label)}</button>`
                  )
                  .join("")}
              </nav>
            </div>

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
            <h1 class="re-hero-title">${escapeHtml(this.agency.tagline)}</h1>
            <p class="re-hero-sub">${escapeHtml(this.agency.description || "")}</p>

            <div class="re-search-shell">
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
      const happyCount = Number(stats.happyClients ?? 300);
      const icons = {
        deed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="m9 15 2 2 4-4"/></svg>',
        verified: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>',
        visit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>',
        installments: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>',
        clients: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
      };
      const signals = [];
      if (trust.readyTitleDeeds !== false) {
        signals.push({ icon: icons.deed, title: "Ready Title Deeds" });
      }
      if (trust.verifiedProperties !== false) {
        signals.push({ icon: icons.verified, title: "Verified Properties" });
      }
      if (trust.freeSiteVisits !== false) {
        signals.push({ icon: icons.visit, title: "Free Site Visits" });
      }
      if (caps.hasInstallment && trust.flexibleInstallments !== false) {
        signals.push({ icon: icons.installments, title: "Flexible Installments" });
      }
      if (Number.isFinite(happyCount) && happyCount > 0) {
        signals.push({
          icon: icons.clients,
          title: `${happyCount.toLocaleString()}+ Happy Clients`,
        });
      }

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
                    </span>
                  </div>`
                )
                .join("")}
            </div>
          </div>
        </section>
      `;
    }

    renderListingsSectionHtml(filtered) {
      const isLandTab = this.state.tab === "land";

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

      const landListings = this.listings.filter((l) => l.category === "land");
      const registeredSizes = Array.from(
        new Set(
          landListings
            .flatMap((l) => [l.specs?.plotSize, l.specs?.acres])
            .map((v) => String(v || "").trim())
            .filter(Boolean)
        )
      );

      const relevantListings = isLandTab
        ? landListings
        : this.listings.filter((l) => l.category !== "land");

      const registeredLocations = Array.from(
        new Set(
          relevantListings
            .flatMap((l) => [l.location?.town, l.location?.county])
            .map((v) => String(v || "").trim())
            .filter(Boolean)
        )
      );

      const baseAmenities = isLandTab
        ? ["Ready Title Deed", "Close to School", "Water on Site", "Near Hospitals", "Electricity / KPLC", "Graded Access Roads", "Beaconed"]
        : ["Ready Title Deed", "Close to School", "Water", "Near Hospitals", "Self-Contained DSQ", "KPLC Token Meter", "Parking"];

      const dynamicAmenities = Array.from(
        new Set([
          ...relevantListings
            .flatMap((l) => [...(l.amenities || []), l.verificationBadge])
            .map((v) => String(v || "").trim())
            .filter(Boolean),
          ...baseAmenities,
        ])
      );

      return `
        <section id="re-listings-section" class="re-section">
          <div class="re-container">
            <div class="re-section-head">
              <div>
                <h2 class="re-section-title">${isLandTab ? "Land &amp; Titled Plots For Sale" : "Houses &amp; Apartments For Sale"}</h2>
                <p class="re-section-sub re-tabular">Showing ${filtered.length} verified ${isLandTab ? "plot" : "property"} listing${filtered.length === 1 ? "" : "s"}</p>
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

            <div class="re-filter-bar">
              <div class="re-filter-pills">
                ${
                  isLandTab
                    ? `
                      <div class="re-filter-field">
                        <label for="re-filter-size">Size</label>
                        <input id="re-filter-size" type="search" list="re-size-suggestions" class="re-input re-filter-control" placeholder="e.g. 50*100 or 0.5 acres" value="${escapeHtml(this.state.sizeFilter)}" aria-label="Filter by registered plot or acre size" />
                        <datalist id="re-size-suggestions">
                          ${registeredSizes.map((sz) => `<option value="${escapeHtml(sz)}"></option>`).join("")}
                        </datalist>
                      </div>
                      <div class="re-filter-field">
                        <label for="re-filter-location">Location</label>
                        <input id="re-filter-location" type="search" list="re-filter-loc-suggestions" class="re-input re-filter-control" placeholder="e.g. Kenol, Kandara" value="${escapeHtml(this.state.locationQuery)}" aria-label="Filter by location" />
                        <datalist id="re-filter-loc-suggestions">
                          ${registeredLocations.map((loc) => `<option value="${escapeHtml(loc)}"></option>`).join("")}
                        </datalist>
                      </div>
                      <div class="re-filter-field">
                        <label for="re-filter-amenity">Amenities</label>
                        <select id="re-filter-amenity" class="re-select re-filter-control" aria-label="Filter by land amenities">
                          <option value="">All Amenities</option>
                          ${dynamicAmenities
                            .map((am) => `<option value="${escapeHtml(am)}" ${this.state.amenityFilter === am ? "selected" : ""}>${escapeHtml(am)}</option>`)
                            .join("")}
                        </select>
                      </div>
                    `
                    : `
                      <div class="re-filter-field">
                        <label for="re-filter-house-type">House Style</label>
                        <select id="re-filter-house-type" class="re-select re-filter-control" aria-label="Filter by house style">
                          <option value="">All Styles</option>
                          ${dynamicHouseTypes
                            .map((ht) => `<option value="${escapeHtml(ht)}" ${this.state.houseTypeFilter === ht ? "selected" : ""}>${escapeHtml(ht)}</option>`)
                            .join("")}
                        </select>
                      </div>
                      <div class="re-filter-field">
                        <label for="re-filter-bedrooms">Bedrooms</label>
                        <select id="re-filter-bedrooms" class="re-select re-filter-control" aria-label="Filter by bedrooms">
                          <option value="">Any Bedrooms</option>
                          <option value="1" ${this.state.bedroomsFilter === "1" ? "selected" : ""}>1 Bedroom</option>
                          <option value="2" ${this.state.bedroomsFilter === "2" ? "selected" : ""}>2 Bedrooms</option>
                          <option value="3" ${this.state.bedroomsFilter === "3" ? "selected" : ""}>3 Bedrooms</option>
                          <option value="4" ${this.state.bedroomsFilter === "4" ? "selected" : ""}>4 Bedrooms</option>
                          <option value="5+" ${this.state.bedroomsFilter === "5+" ? "selected" : ""}>5+ Bedrooms</option>
                        </select>
                      </div>
                      <div class="re-filter-field">
                        <label for="re-filter-location">Location</label>
                        <input id="re-filter-location" type="search" list="re-filter-loc-suggestions" class="re-input re-filter-control" placeholder="e.g. Kenol, Kiambu" value="${escapeHtml(this.state.locationQuery)}" aria-label="Filter by location" />
                        <datalist id="re-filter-loc-suggestions">
                          ${registeredLocations.map((loc) => `<option value="${escapeHtml(loc)}"></option>`).join("")}
                        </datalist>
                      </div>
                      <div class="re-filter-field">
                        <label for="re-filter-amenity">Amenities</label>
                        <select id="re-filter-amenity" class="re-select re-filter-control" aria-label="Filter by house amenities">
                          <option value="">All Amenities</option>
                          ${dynamicAmenities
                            .map((am) => `<option value="${escapeHtml(am)}" ${this.state.amenityFilter === am ? "selected" : ""}>${escapeHtml(am)}</option>`)
                            .join("")}
                        </select>
                      </div>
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
        if (item.specs?.acres && item.specs.acres !== item.specs?.plotSize) specs.push(item.specs.acres);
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
              ${(() => {
                const plan = item.price?.installmentPlan;
                const priceNum = Number(item.price?.amount || 0);
                const depAmt = Number(plan?.depositAmount || 0) ||
                  (plan?.depositPercent && priceNum > 0
                    ? Math.round((priceNum * Number(plan.depositPercent)) / 100)
                    : 0);
                return depAmt > 0
                  ? `<span class="re-card-deposit-tag">Deposit ${escapeHtml(formatKes(depAmt))}</span>`
                  : "";
              })()}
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

    renderAboutAndLeadSectionHtml() {
      const office = this.agency.contact?.offices?.[0];
      const testimonials = this.agency.testimonials || [];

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
      const plan = item.price?.installmentPlan || null;
      const depositAmt =
        Number(plan?.depositAmount || 0) ||
        (plan?.depositPercent && cashPrice > 0
          ? Math.round((cashPrice * Number(plan.depositPercent)) / 100)
          : 0);
      const maxMonths = Number(plan?.months || 0);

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
              depositAmt > 0 || maxMonths > 0
                ? `
                    <div class="re-calc-box">
                      <h3 style="margin:0 0 0.55rem;font-size:0.95rem;font-weight:800">Payment Terms</h3>
                      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:0.75rem;font-size:0.86rem" class="re-tabular">
                        ${cashPrice > 0 ? `<div><span style="display:block;color:var(--brand-muted);font-size:0.74rem;font-weight:700">Price</span><strong>${escapeHtml(formatKes(cashPrice))}</strong></div>` : ""}
                        ${depositAmt > 0 ? `<div><span style="display:block;color:var(--brand-muted);font-size:0.74rem;font-weight:700">Deposit Amount</span><strong>${escapeHtml(formatKes(depositAmt))}</strong></div>` : ""}
                        ${maxMonths > 0 ? `<div><span style="display:block;color:var(--brand-muted);font-size:0.74rem;font-weight:700">Max Installments</span><strong>Up to ${maxMonths} Month${maxMonths === 1 ? "" : "s"}</strong></div>` : ""}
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
          this.state.sizeFilter = "";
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
                // ignore non-selectable input types
              }
            }
          }
        }
      };

      this.mountEl.querySelector("#re-filter-size")?.addEventListener("input", (ev) => {
        reRenderPreservingInput(ev.target, (v) => {
          this.state.sizeFilter = v;
        });
      });

      this.mountEl.querySelector("#re-filter-location")?.addEventListener("input", (ev) => {
        reRenderPreservingInput(ev.target, (v) => {
          this.state.locationQuery = v;
        });
      });

      this.mountEl.querySelector("#re-filter-amenity")?.addEventListener("change", (ev) => {
        this.state.amenityFilter = ev.target.value;
        this.render();
      });

      const resetAll = () => {
        this.state.locationQuery = "";
        this.state.categoryFilter = "";
        this.state.houseTypeFilter = "";
        this.state.bedroomsFilter = "";
        this.state.sizeFilter = "";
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

      const syncHeroScrollVisibility = () => {
        const heroEl = this.mountEl.querySelector("#re-top");
        const headerEl = this.mountEl.querySelector(".re-header");
        const switcherEl = this.mountEl.querySelector("#re-header-switcher");
        if (!heroEl || !switcherEl) return;
        const headerHeight = headerEl ? headerEl.offsetHeight : 64;
        const past = heroEl.getBoundingClientRect().bottom <= headerHeight + 16;
        if (past !== this.state.pastHero) {
          this.state.pastHero = past;
        }
        switcherEl.classList.toggle("is-visible", past);
        if (headerEl) headerEl.classList.toggle("is-past-hero", past);
      };

      if (typeof window !== "undefined") {
        if (this._onWindowScroll) {
          window.removeEventListener("scroll", this._onWindowScroll);
          window.removeEventListener("resize", this._onWindowScroll);
        }
        this._onWindowScroll = syncHeroScrollVisibility;
        window.addEventListener("scroll", this._onWindowScroll, { passive: true });
        window.addEventListener("resize", this._onWindowScroll, { passive: true });
      }
      syncHeroScrollVisibility();
    }
  }

  global.Store254RealEstateApp = RealEstateStorefrontApp;
})(typeof window !== "undefined" ? window : globalThis);
