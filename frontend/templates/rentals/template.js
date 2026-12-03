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

  function formatRentPrice(pricing) {
    if (!pricing) return "Negotiable";
    if (pricing.pricingMode === "negotiable" && !pricing.amount) return "Negotiable";
    if (pricing.pricingMode === "per-sqft-ksh" && pricing.pricePerSqft) {
      return `KSh ${Number(pricing.pricePerSqft).toLocaleString("en-KE")} / sq.ft`;
    }
    const base = `KSh ${Number(pricing.amount || 0).toLocaleString("en-KE")} / mo`;
    return pricing.negotiable ? `${base} (Neg.)` : base;
  }

  function formatAvailability(avail) {
    if (!avail) return { label: "Vacant Now", cls: "is-vacant" };
    if (avail.status === "next-month") {
      return {
        label: avail.availableFrom ? `From ${avail.availableFrom}` : "Available Next Month",
        cls: "is-next",
      };
    }
    if (avail.status === "units-remaining" || Number(avail.unitsRemaining) > 1) {
      return {
        label: `${avail.unitsRemaining || 2} Units Remaining`,
        cls: "is-units",
      };
    }
    if (avail.status === "occupied") {
      return { label: "Occupied", cls: "is-next" };
    }
    return { label: "Vacant Now", cls: "is-vacant" };
  }

  function buildWaHref(phone, message) {
    let digits = String(phone || "").replace(/\D/g, "");
    if (digits.startsWith("0") && digits.length === 10) digits = `254${digits.slice(1)}`;
    if (!digits) return "";
    const u = new URL(`https://wa.me/${digits}`);
    if (message) u.searchParams.set("text", message);
    return u.href;
  }

  class Store254RentalsApp {
    constructor(options) {
      this.mountEl = options.mountEl;
      this.agency = options.agency || global.Store254RentalsData.DEMO_RENTAL_AGENCY;
      this.listings = Array.isArray(options.listings) ? options.listings : [];
      this.isPreview = Boolean(options.isPreview);
      this.apiSubmitInquiry = options.apiSubmitInquiry || null;
      this.state = {
        primaryType: "all", // all | residential | commercial | mixed-use
        unitType: "",
        availability: "",
        locationQuery: "",
        maxRent: "",
        selectedUtilities: [],
      };
    }

    getUnitOptionsForPrimary() {
      const data = global.Store254RentalsData;
      if (this.state.primaryType === "residential") return data.RESIDENTIAL_UNIT_OPTIONS;
      if (this.state.primaryType === "commercial") return data.COMMERCIAL_UNIT_OPTIONS;
      return data.ALL_UNIT_OPTIONS;
    }

    getFilteredListings() {
      const s = this.state;
      const locQ = String(s.locationQuery || "").trim().toLowerCase();
      const maxRent = Number(s.maxRent) || 0;

      return this.listings.filter((item) => {
        if (s.primaryType !== "all" && item.primaryType !== s.primaryType) return false;
        if (s.unitType && item.unitType !== s.unitType) return false;
        if (s.availability && item.availability?.status !== s.availability) return false;
        if (maxRent > 0 && Number(item.pricing?.amount || 0) > maxRent) return false;
        if (locQ) {
          const hay = [item.title, item.location?.town, item.location?.county, item.location?.estate, item.location?.landmarkDistance]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!hay.includes(locQ)) return false;
        }
        if (s.selectedUtilities.length > 0) {
          const utils = new Set((item.utilities || []).map((u) => u.toLowerCase()));
          for (const want of s.selectedUtilities) {
            if (!utils.has(want.toLowerCase())) return false;
          }
        }
        return true;
      });
    }

    render() {
      if (!this.mountEl) return;
      if (global.Store254RealEstateTheme) {
        global.Store254RealEstateTheme.applyBrandTheme(
          this.agency.theme?.primary || "#0d9488",
          this.mountEl
        );
      }

      const filtered = this.getFilteredListings();
      const unitOptions = this.getUnitOptionsForPrimary();
      const data = global.Store254RentalsData;
      const waGeneral = buildWaHref(
        this.agency.contact?.whatsapp || this.agency.contact?.phone,
        `Hi ${this.agency.name}, I am looking for a rental unit.`
      );

      this.mountEl.className = "rent-root";
      this.mountEl.innerHTML = `
        <header class="rent-header">
          <div class="rent-container rent-header-inner">
            <a href="#rent-top" class="rent-brand">
              <span class="rent-logo">${esc((this.agency.name || "R").slice(0, 1).toUpperCase())}</span>
              <div>
                <strong style="display:block;font-size:1rem">${esc(this.agency.name)}</strong>
                <span style="display:block;font-size:0.74rem;color:var(--rent-muted)">Residential &amp; Commercial Rentals</span>
              </div>
            </a>
            <div style="display:flex;gap:0.5rem;align-items:center">
              ${waGeneral ? `<a href="${esc(waGeneral)}" target="_blank" rel="noopener noreferrer" class="rent-btn-wa">WhatsApp</a>` : ""}
              <button type="button" class="rent-btn-primary" id="rent-book-viewing-btn">Book Viewing</button>
            </div>
          </div>
        </header>

        <section id="rent-top" class="rent-hero">
          <div class="rent-container">
            <span style="display:inline-block;padding:0.28rem 0.8rem;border-radius:9999px;background:rgba(255,255,255,0.14);font-size:0.75rem;font-weight:700">
              🇰🇪 Direct Kenyan Rentals • Transparent Deposit &amp; Utility Terms
            </span>
            <h1 class="rent-hero-title">${esc(this.agency.tagline)}</h1>
            <p style="margin:0.65rem 0 0;color:rgba(248,250,252,0.88);max-width:44rem;font-size:0.94rem">${esc(this.agency.description || "")}</p>

            <div class="rent-search-card">
              <div class="rent-primary-tabs" role="tablist" aria-label="Primary rental type">
                ${[
                  ["all", "All Rentals"],
                  ["residential", "Residential Houses"],
                  ["commercial", "Commercial Spaces"],
                  ["mixed-use", "Mixed-Use"],
                ]
                  .map(
                    ([val, label]) =>
                      `<button type="button" class="rent-tab ${this.state.primaryType === val ? "is-active" : ""}" data-rent-primary="${val}">${label}</button>`
                  )
                  .join("")}
              </div>

              <form id="rent-search-form" class="rent-search-grid">
                <div class="rent-field">
                  <label for="rent-loc-q">Location / Estate</label>
                  <input id="rent-loc-q" class="rent-input" placeholder="e.g. Kenol, Ruaka, Kilimani, Westlands" value="${esc(this.state.locationQuery)}" />
                </div>
                <div class="rent-field">
                  <label for="rent-unit-select">Unit / Space Type</label>
                  <select id="rent-unit-select" class="rent-select">
                    <option value="">All Unit Types</option>
                    ${unitOptions
                      .map(
                        (opt) =>
                          `<option value="${esc(opt.value)}" ${this.state.unitType === opt.value ? "selected" : ""}>${esc(opt.label)}</option>`
                      )
                      .join("")}
                  </select>
                </div>
                <div class="rent-field">
                  <label for="rent-avail-select">Availability</label>
                  <select id="rent-avail-select" class="rent-select">
                    <option value="">Any Status</option>
                    <option value="vacant-now" ${this.state.availability === "vacant-now" ? "selected" : ""}>Vacant Now</option>
                    <option value="next-month" ${this.state.availability === "next-month" ? "selected" : ""}>Available Next Month</option>
                    <option value="units-remaining" ${this.state.availability === "units-remaining" ? "selected" : ""}>Units Remaining</option>
                  </select>
                </div>
                <div class="rent-field">
                  <label for="rent-max-ksh">Max Monthly Rent (KSh)</label>
                  <input id="rent-max-ksh" type="number" min="0" step="1000" class="rent-input rent-tabular" placeholder="e.g. 30,000" value="${esc(this.state.maxRent)}" />
                </div>
                <button type="submit" class="rent-btn-primary" style="height:2.55rem">Find Rentals</button>
              </form>

              <div class="rent-utility-bar" aria-label="Filter by utilities and amenities">
                ${data.UTILITY_OPTIONS.slice(0, 8)
                  .map((util) => {
                    const active = this.state.selectedUtilities.includes(util);
                    return `<button type="button" class="rent-util-chip ${active ? "is-active" : ""}" data-rent-util="${esc(util)}">${active ? "✓ " : ""}${esc(util)}</button>`;
                  })
                  .join("")}
              </div>
            </div>
          </div>
        </section>

        <main class="rent-container" style="padding-block:2rem">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;margin-bottom:1.15rem">
            <div>
              <h2 style="margin:0;font-size:1.35rem;font-weight:800">Available Rental Units</h2>
              <p class="rent-tabular" style="margin:0.2rem 0 0;font-size:0.86rem;color:var(--rent-muted)">${filtered.length} rental listing${filtered.length === 1 ? "" : "s"} found</p>
            </div>
            <button type="button" id="rent-reset-btn" class="rent-btn-secondary">Reset Filters</button>
          </div>

          ${
            filtered.length
              ? `<div class="rent-grid">${filtered.map((r) => this.renderRentalCard(r)).join("")}</div>`
              : `<div style="background:#fff;border:1px solid var(--rent-border);border-radius:1rem;padding:2.5rem;text-align:center">
                  <h3 style="margin:0 0 0.4rem;font-weight:800">No rentals match those filters</h3>
                  <p style="margin:0 0 1rem;font-size:0.88rem;color:var(--rent-muted)">Try widening your budget or clearing a utility chip.</p>
                  <button type="button" id="rent-empty-reset" class="rent-btn-primary">Show All Rentals</button>
                </div>`
          }
        </main>

        <div id="rent-detail-modal" class="rent-modal-backdrop hidden" role="dialog" aria-modal="true">
          <div class="rent-modal-panel" id="rent-detail-panel"></div>
        </div>
      `;

      this.bindEvents();
    }

    renderRentalCard(item) {
      const avail = formatAvailability(item.availability);
      const depLabel =
        global.Store254RentalsData.DEPOSIT_LABELS[item.pricing?.depositType] || "Deposit Applies";
      const waHref = buildWaHref(
        item.contact?.whatsapp || this.agency.contact?.phone,
        `Hi ${this.agency.name}, I'd like to view "${item.title}" (${formatRentPrice(item.pricing)}) in ${item.location?.town}.`
      );

      return `
        <article class="rent-card">
          <div class="rent-card-media" data-rent-open="${esc(item.id)}">
            ${item.media?.images?.[0] ? `<img src="${esc(item.media.images[0])}" alt="${esc(item.title)}" loading="lazy" />` : ""}
            <div class="rent-badge-row">
              <span class="rent-pill is-type">${esc(item.primaryType)} • ${esc(item.unitTypeLabel)}</span>
              <span class="rent-pill ${avail.cls}">${esc(avail.label)}</span>
            </div>
          </div>
          <div class="rent-card-body">
            <div style="display:flex;align-items:baseline;justify-content:space-between;gap:0.4rem;flex-wrap:wrap">
              <span class="rent-price rent-tabular">${esc(formatRentPrice(item.pricing))}</span>
              <span class="rent-deposit-tag">${esc(depLabel)}</span>
            </div>
            <h3 style="margin:0.45rem 0 0.25rem;font-size:0.98rem;font-weight:800;cursor:pointer" data-rent-open="${esc(item.id)}">${esc(item.title)}</h3>
            <p style="margin:0;font-size:0.8rem;color:var(--rent-muted);font-weight:600">📍 ${esc([item.location?.town, item.location?.landmarkDistance || item.location?.county].filter(Boolean).join(" — "))}</p>
            <div class="rent-chips">
              ${item.pricing?.floorAreaSqft ? `<span class="rent-chip rent-tabular">${item.pricing.floorAreaSqft} sq.ft</span>` : ""}
              ${(item.utilities || []).slice(0, 3).map((u) => `<span class="rent-chip">${esc(u)}</span>`).join("")}
            </div>
            <div style="display:grid;grid-template-columns:1fr auto;gap:0.5rem;margin-top:auto;padding-top:0.9rem">
              <button type="button" class="rent-btn-primary" data-rent-open="${esc(item.id)}">View Terms &amp; Book</button>
              ${waHref ? `<a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="rent-btn-wa">WhatsApp</a>` : ""}
            </div>
          </div>
        </article>
      `;
    }

    openDetail(id) {
      const item = this.listings.find((l) => l.id === id);
      if (!item) return;
      const panel = this.mountEl.querySelector("#rent-detail-panel");
      if (!panel) return;
      const avail = formatAvailability(item.availability);
      const depLabel =
        global.Store254RentalsData.DEPOSIT_LABELS[item.pricing?.depositType] || "Deposit";
      const totalMoveIn =
        Number(item.pricing?.amount || 0) +
        Number(item.pricing?.depositAmount || 0) +
        Number(item.pricing?.utilityDeposit || 0) +
        Number(item.pricing?.serviceCharge || 0);
      const waHref = buildWaHref(
        item.contact?.whatsapp || this.agency.contact?.phone,
        `Hi ${this.agency.name}, I'd like to book a viewing for ${item.title} (${formatRentPrice(item.pricing)}).`
      );

      panel.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:1rem 1.35rem;border-bottom:1px solid var(--rent-border)">
          <div>
            <span class="rent-pill ${avail.cls}">${esc(avail.label)}</span>
            <h2 style="margin:0.35rem 0 0;font-size:1.15rem;font-weight:800">${esc(item.title)}</h2>
          </div>
          <button type="button" id="rent-detail-close" style="border:0;background:#f1f5f9;width:2.2rem;height:2.2rem;border-radius:9999px;font-weight:800;cursor:pointer">✕</button>
        </div>
        <div style="padding:1.25rem 1.35rem;display:grid;gap:1rem">
          ${item.media?.images?.[0] ? `<img src="${esc(item.media.images[0])}" alt="${esc(item.title)}" style="width:100%;max-height:320px;object-fit:cover;border-radius:0.85rem" />` : ""}
          <p style="margin:0;font-size:0.9rem;color:var(--rent-muted)">${esc(item.description)}</p>

          <div style="background:var(--brand-primary-soft);border-radius:0.85rem;padding:1rem" class="rent-tabular">
            <h3 style="margin:0 0 0.55rem;font-size:0.95rem;font-weight:800">Rental Pricing &amp; Move-In Breakdown</h3>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:0.65rem;font-size:0.84rem">
              <div><span style="display:block;font-size:0.72rem;color:var(--rent-muted)">Monthly Rent</span><strong>${esc(formatRentPrice(item.pricing))}</strong></div>
              <div><span style="display:block;font-size:0.72rem;color:var(--rent-muted)">${esc(depLabel)}</span><strong>KSh ${Number(item.pricing?.depositAmount || 0).toLocaleString()}</strong></div>
              ${item.pricing?.utilityDeposit ? `<div><span style="display:block;font-size:0.72rem;color:var(--rent-muted)">Water / Elec. Deposit</span><strong>KSh ${Number(item.pricing.utilityDeposit).toLocaleString()}</strong></div>` : ""}
              ${item.pricing?.serviceCharge ? `<div><span style="display:block;font-size:0.72rem;color:var(--rent-muted)">Service Charge</span><strong>KSh ${Number(item.pricing.serviceCharge).toLocaleString()} / mo</strong></div>` : ""}
              <div><span style="display:block;font-size:0.72rem;color:var(--rent-muted)">Estimated Move-In</span><strong style="color:var(--brand-primary)">KSh ${totalMoveIn.toLocaleString()}</strong></div>
            </div>
          </div>

          ${
            item.utilities?.length
              ? `<div>
                  <h3 style="margin:0 0 0.45rem;font-size:0.92rem;font-weight:800">Utilities &amp; Security</h3>
                  <div class="rent-chips">${item.utilities.map((u) => `<span class="rent-chip">✓ ${esc(u)}</span>`).join("")}</div>
                </div>`
              : ""
          }

          <div style="display:flex;gap:0.6rem;flex-wrap:wrap;padding-top:0.5rem;border-top:1px solid var(--rent-border)">
            ${waHref ? `<a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="rent-btn-wa">💬 Book Viewing on WhatsApp</a>` : ""}
            ${item.contact?.phone ? `<a href="tel:${esc(item.contact.phone)}" class="rent-btn-secondary">📞 Call ${esc(item.contact.phone)}</a>` : ""}
          </div>
        </div>
      `;

      this.mountEl.querySelector("#rent-detail-modal")?.classList.remove("hidden");
      panel.querySelector("#rent-detail-close")?.addEventListener("click", () => {
        this.mountEl.querySelector("#rent-detail-modal")?.classList.add("hidden");
      });
    }

    bindEvents() {
      this.mountEl.querySelectorAll("[data-rent-primary]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.primaryType = btn.dataset.rentPrimary;
          this.state.unitType = "";
          this.render();
        });
      });

      this.mountEl.querySelector("#rent-search-form")?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        this.state.locationQuery = this.mountEl.querySelector("#rent-loc-q")?.value || "";
        this.state.unitType = this.mountEl.querySelector("#rent-unit-select")?.value || "";
        this.state.availability = this.mountEl.querySelector("#rent-avail-select")?.value || "";
        this.state.maxRent = this.mountEl.querySelector("#rent-max-ksh")?.value || "";
        this.render();
      });

      this.mountEl.querySelectorAll("[data-rent-util]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const val = btn.dataset.rentUtil;
          const idx = this.state.selectedUtilities.indexOf(val);
          if (idx >= 0) this.state.selectedUtilities.splice(idx, 1);
          else this.state.selectedUtilities.push(val);
          this.render();
        });
      });

      const reset = () => {
        this.state = { primaryType: "all", unitType: "", availability: "", locationQuery: "", maxRent: "", selectedUtilities: [] };
        this.render();
      };
      this.mountEl.querySelector("#rent-reset-btn")?.addEventListener("click", reset);
      this.mountEl.querySelector("#rent-empty-reset")?.addEventListener("click", reset);

      this.mountEl.querySelectorAll("[data-rent-open]").forEach((el) => {
        el.addEventListener("click", () => this.openDetail(el.dataset.rentOpen));
      });

      this.mountEl.querySelector("#rent-detail-modal")?.addEventListener("click", (ev) => {
        if (ev.target === ev.currentTarget) ev.currentTarget.classList.add("hidden");
      });
    }
  }

  global.Store254RentalsApp = Store254RentalsApp;
})(typeof window !== "undefined" ? window : globalThis);
