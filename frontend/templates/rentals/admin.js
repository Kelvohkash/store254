(function (global) {
  "use strict";

  const STATE = {
    initialized: false,
    tenant: null,
    subFilter: "ALL", // ALL | residential | commercial | mixed-use | vacant-now
    modalImages: [],
    editingId: null,
    inquiries: [],
  };

  function getData() {
    return global.Store254RentalsData || {
      RESIDENTIAL_UNIT_OPTIONS: [
        { value: "single-room-shared", label: "Single Room (Shared Facilities)", short: "Single Room (Shared)" },
        { value: "single-room-ensuite", label: "Single Room (Ensuite)", short: "Single Room (Ensuite)" },
        { value: "double-room", label: "Double Room", short: "Double Room" },
        { value: "bedsitter", label: "Bedsitter", short: "Bedsitter" },
        { value: "1br", label: "One Bedroom (1BR)", short: "1 Bedroom" },
        { value: "2br", label: "Two Bedroom (2BR)", short: "2 Bedroom" },
        { value: "3br", label: "Three Bedroom (3BR)", short: "3 Bedroom" },
        { value: "4br-plus", label: "Four Bedroom+ (4BR+)", short: "4BR+" },
        { value: "maisonette", label: "Maisonette", short: "Maisonette" },
        { value: "bungalow", label: "Bungalow", short: "Bungalow" },
        { value: "townhouse", label: "Townhouse", short: "Townhouse" },
        { value: "sq", label: "Servant Quarter (SQ)", short: "Servant Quarter (SQ)" },
      ],
      COMMERCIAL_UNIT_OPTIONS: [
        { value: "shop-stall-kiosk", label: "Retail Shop / Stall / Kiosk", short: "Shop / Stall" },
        { value: "office-suite", label: "Office Space / Suite", short: "Office Suite" },
        { value: "warehouse-godown", label: "Warehouse / Godown / Storage Unit", short: "Warehouse / Godown" },
        { value: "workshop-industrial", label: "Workshop / Light Industrial Unit", short: "Workshop / Industrial" },
        { value: "eatery-hall-showroom", label: "Eatery / Retail Hall / Showroom", short: "Eatery / Showroom" },
      ],
      UTILITY_OPTIONS: [
        "Prepaid Electricity Tokens",
        "Borehole Water",
        "Piped Council Water",
        "Wi-Fi / Fibre Ready",
        "Perimeter Wall",
        "CCTV Surveillance",
        "Gated Compound",
        "24/7 Manned Security",
        "Parking Slots",
        "Backup Generator",
        "3-Phase Power",
        "Loading Bay",
      ],
      DEPOSIT_LABELS: {
        "1-month": "1 Month Rent Deposit",
        "2-months": "2 Months Rent Deposit",
        "no-deposit": "No Deposit Required",
        "water-electricity-deposit": "1 Month + Water/Electricity Deposit",
        custom: "Custom Deposit Terms",
      },
      getUnitTypeLabel: (u) => String(u || "Rental Unit"),
      isStoreItemRental: (item) =>
        Boolean(item?.metadata?.rental) ||
        ["rent", "lease"].includes(String(item?.metadata?.realEstate?.transactionType || "").toLowerCase()),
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

  function formatKsh(n) {
    return `KSh ${Number(n || 0).toLocaleString("en-KE")}`;
  }

  const PAGE_TEXT = {
    dashboard: {
      title: "Rentals Overview",
      subtitle: "Manage residential & commercial rentals, vacancies, and viewing leads",
    },
    products: {
      title: "Rental Units & Commercial Spaces",
      subtitle: "Publish bedsitters, 1BR-4BR homes, shops, offices, and godowns with clear KSh terms",
    },
    categories: {
      title: "Auto-Sorted Rental Categories",
      subtitle: "Listings automatically organise into Residential & Commercial unit types",
    },
    orders: {
      title: "Viewing Bookings & Tenant Leads",
      subtitle: "Follow up on house viewing requests and commercial space inquiries",
    },
  };

  function getRentalItemDetails(item) {
    const rental = item?.metadata?.rental || {};
    const reMeta = item?.metadata?.realEstate || {};
    const attrs = item?.attributes || {};
    const data = getData();

    const primaryType = rental.primaryType || (
      String(reMeta.category || "").toLowerCase() === "commercial" ? "commercial" : "residential"
    );
    const unitType = rental.unitType || (
      primaryType === "commercial"
        ? "shop-stall-kiosk"
        : String(attrs.bedrooms) === "0"
          ? "bedsitter"
          : String(attrs.bedrooms) === "1"
            ? "1br"
            : String(attrs.bedrooms) === "2"
              ? "2br"
              : String(attrs.bedrooms) === "3"
                ? "3br"
                : Number(attrs.bedrooms) >= 4
                  ? "4br-plus"
                  : "1br"
    );
    const pricingMode = rental.pricingMode || "monthly-ksh";
    const monthlyRent = Number(rental.monthlyRentKsh ?? item?.basePrice ?? 0);
    const depositStructure = rental.depositStructure || "1-month";
    const depositLabel =
      rental.depositCustomNote ||
      data.DEPOSIT_LABELS[depositStructure] ||
      "1 Month Rent Deposit";
    const availabilityStatus = rental.availabilityStatus || (
      reMeta.status === "reserved" || reMeta.status === "sold" ? "occupied" : "vacant-now"
    );
    const utilities = Array.isArray(rental.utilities) && rental.utilities.length
      ? rental.utilities
      : Array.isArray(attrs.amenities)
        ? attrs.amenities
        : [];
    const locationText = attrs.location || rental.estate || rental.town || "Kenya";
    const landmark = reMeta.landmarkDistance || rental.landmarkDistance || "";

    return {
      rental,
      reMeta,
      attrs,
      primaryType,
      unitType,
      unitLabel: data.getUnitTypeLabel(unitType),
      pricingMode,
      monthlyRent,
      ratePerSqFtKsh: Number(rental.ratePerSqFtKsh || 0) || null,
      floorAreaSqFt: Number(rental.floorAreaSqFt || 0) || null,
      depositStructure,
      depositLabel,
      depositAmountKsh: rental.depositAmountKsh != null ? Number(rental.depositAmountKsh) : null,
      utilityDepositKsh: Number(rental.utilityDepositKsh || 0) || 0,
      serviceChargeKsh: Number(rental.serviceChargeKsh || reMeta.serviceCharge || 0) || 0,
      availabilityStatus,
      unitsRemaining: rental.unitsRemaining != null ? Number(rental.unitsRemaining) : null,
      availableFrom: rental.availableFrom || "",
      utilities,
      parkingSlots: Number(rental.parkingSlots ?? attrs.parking ?? 0) || 0,
      facilityMode: rental.facilityMode || "self-contained",
      leaseTerm: rental.leaseTerm || "",
      locationText,
      landmark,
    };
  }

  function availabilityBadgeHtml(details) {
    if (details.availabilityStatus === "next-month") {
      return `<span class="rental-badge avail-next">Next Month${details.availableFrom ? ` · ${esc(details.availableFrom)}` : ""}</span>`;
    }
    if (details.availabilityStatus === "units-remaining") {
      const count = details.unitsRemaining || 1;
      return `<span class="rental-badge avail-units">${count} Unit${count === 1 ? "" : "s"} Left</span>`;
    }
    if (details.availabilityStatus === "occupied") {
      return '<span class="rental-badge avail-occupied">Occupied / Taken</span>';
    }
    return '<span class="rental-badge avail-vacant">Vacant Now</span>';
  }

  function primaryBadgeHtml(primaryType) {
    if (primaryType === "commercial") {
      return '<span class="rental-badge primary-comm">Commercial</span>';
    }
    if (primaryType === "mixed-use") {
      return '<span class="rental-badge primary-mix">Mixed-Use</span>';
    }
    return '<span class="rental-badge primary-res">Residential</span>';
  }

  function formatRentSummary(details) {
    if (details.pricingMode === "negotiable") {
      return details.monthlyRent > 0 ? `${formatKsh(details.monthlyRent)} / mo (Negotiable)` : "Rent Negotiable";
    }
    if (details.pricingMode === "per-sqft-ksh" && details.ratePerSqFtKsh) {
      return `${formatKsh(details.ratePerSqFtKsh)} / sq.ft${details.floorAreaSqFt ? ` (${details.floorAreaSqFt} sq.ft)` : ""}`;
    }
    return `${formatKsh(details.monthlyRent)} / mo`;
  }

  function renderRentalsWorkspace(targetEl, allItems) {
    if (!targetEl) return;
    const data = getData();
    const rentalsOnly = (Array.isArray(allItems) ? allItems : []).filter((item) => data.isStoreItemRental(item));

    const searchEl = document.getElementById("product-search");
    const q = (searchEl?.value || "").trim().toLowerCase();

    const filtered = rentalsOnly.filter((item) => {
      const d = getRentalItemDetails(item);
      if (STATE.subFilter === "vacant-now") {
        if (d.availabilityStatus !== "vacant-now" && d.availabilityStatus !== "units-remaining") return false;
      } else if (STATE.subFilter !== "ALL" && d.primaryType !== STATE.subFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.title || ""} ${d.unitLabel} ${d.locationText} ${d.landmark} ${d.utilities.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (typeof global.updateProductCountBadge === "function") {
      global.updateProductCountBadge(filtered.length);
    }

    const resCount = rentalsOnly.filter((i) => getRentalItemDetails(i).primaryType === "residential").length;
    const commCount = rentalsOnly.filter((i) => getRentalItemDetails(i).primaryType === "commercial").length;
    const mixCount = rentalsOnly.filter((i) => getRentalItemDetails(i).primaryType === "mixed-use").length;
    const vacCount = rentalsOnly.filter((i) => {
      const st = getRentalItemDetails(i).availabilityStatus;
      return st === "vacant-now" || st === "units-remaining";
    }).length;

    targetEl.innerHTML = `
      <div class="rental-admin-shell">
        <div class="rental-admin-header-strip">
          <div>
            <div style="font-size:0.86rem;font-weight:800;color:#0f172a">
              Kenyan Rentals Directory &amp; Vacancy Manager
            </div>
            <div style="font-size:0.74rem;color:#475569">
              Dedicated Residential (Single Rooms, Bedsitters, 1BR-4BR+, Maisonettes) &amp; Commercial (Shops, Offices, Godowns) workflow — separated from Land &amp; For-Sale stock.
            </div>
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap">
            <button type="button" onclick="window.Store254RentalsAdmin.openModal(null, { primaryType: 'residential' })" class="btn-secondary text-xs">+ Residential Rental</button>
            <button type="button" onclick="window.Store254RentalsAdmin.openModal(null, { primaryType: 'commercial' })" class="btn-primary text-xs">+ Commercial Space</button>
          </div>
        </div>

        <div class="rental-admin-subtabs">
          ${[
            ["ALL", `All Rentals (${rentalsOnly.length})`],
            ["residential", `Residential (${resCount})`],
            ["commercial", `Commercial (${commCount})`],
            ["mixed-use", `Mixed-Use (${mixCount})`],
            ["vacant-now", `Vacant / Available (${vacCount})`],
          ]
            .map(
              ([key, label]) =>
                `<button type="button" data-rental-subfilter="${key}" class="text-xs ${STATE.subFilter === key ? "btn-primary" : "btn-secondary"}">${esc(label)}</button>`
            )
            .join("")}
        </div>

        ${
          filtered.length
            ? `<div class="rental-admin-grid">${filtered
                .map((item) => {
                  const d = getRentalItemDetails(item);
                  const img =
                    item.images?.[0] ||
                    (data.buildRentalArtSvg ? data.buildRentalArtSvg(d.primaryType, d.unitType) : "");
                  return `
                    <article class="rental-unit-card">
                      <div class="rental-unit-card-media">
                        ${img ? `<img src="${esc(img)}" alt="${esc(item.title)}" loading="lazy" />` : ""}
                        <div class="rental-unit-card-badges">
                          ${primaryBadgeHtml(d.primaryType)}
                          ${availabilityBadgeHtml(d)}
                        </div>
                      </div>
                      <div class="rental-unit-card-body">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem">
                          <span style="font-size:0.7rem;font-weight:800;color:#0f766e;text-transform:uppercase;letter-spacing:0.03em">${esc(d.unitLabel)}</span>
                          <span style="font-size:0.68rem;font-weight:700;color:${item.status === "PUBLISHED" ? "#047857" : "#64748b"}">${esc(item.status || "PUBLISHED")}</span>
                        </div>
                        <h4 style="margin:0;font-size:0.95rem;font-weight:800;color:#0f172a;line-height:1.3">${esc(item.title)}</h4>
                        <div style="font-size:0.76rem;color:#475569">
                          ${esc(d.locationText)}${d.landmark ? ` · ${esc(d.landmark)}` : ""}
                        </div>
                        <div style="font-size:1rem;font-weight:900;color:#0f172a;margin-top:0.15rem">
                          ${esc(formatRentSummary(d))}
                        </div>
                        <div style="font-size:0.72rem;color:#334155;font-weight:600">
                          Deposit: ${esc(d.depositLabel)}${d.utilityDepositKsh > 0 ? ` · Utility Dep: ${formatKsh(d.utilityDepositKsh)}` : ""}${d.serviceChargeKsh > 0 ? ` · Service: ${formatKsh(d.serviceChargeKsh)}/mo` : ""}
                        </div>
                        <div class="rental-util-pills">
                          ${d.utilities.slice(0, 4).map((u) => `<span class="rental-util-pill">${esc(u)}</span>`).join("")}
                          ${d.utilities.length > 4 ? `<span class="rental-util-pill">+${d.utilities.length - 4} more</span>` : ""}
                        </div>
                      </div>
                      <div class="rental-unit-card-footer">
                        <span style="font-size:0.68rem;color:#64748b;font-weight:600">${esc(item.categoryName || "Auto-Categorized")}</span>
                        <div style="display:flex;gap:0.35rem">
                          <button type="button" onclick="window.Store254RentalsAdmin.openModal(${JSON.stringify(item.id)})" class="btn-secondary text-xs" style="padding:0.3rem 0.65rem">Edit Unit</button>
                          <button type="button" onclick="deleteProduct(${JSON.stringify(item.id)}, ${JSON.stringify(item.title)})" class="btn-secondary text-xs" style="padding:0.3rem 0.55rem;color:#dc2626">Delete</button>
                        </div>
                      </div>
                    </article>
                  `;
                })
                .join("")}</div>`
            : `<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
                 <p class="text-sm font-bold text-slate-700">No rental units match this filter yet.</p>
                 <p class="text-xs text-slate-500">Add a residential unit (Single Room, Bedsitter, 1BR-4BR, Maisonette) or commercial space (Shop, Office, Godown) — categories are auto-assigned automatically.</p>
                 <div class="flex justify-center gap-2 pt-1">
                   <button type="button" onclick="window.Store254RentalsAdmin.openModal(null, { primaryType: 'residential' })" class="btn-primary text-xs">+ Add Residential Rental</button>
                   <button type="button" onclick="window.Store254RentalsAdmin.openModal(null, { primaryType: 'commercial' })" class="btn-secondary text-xs">+ Add Commercial Space</button>
                 </div>
               </div>`
        }
      </div>
    `;

    targetEl.querySelectorAll("[data-rental-subfilter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        STATE.subFilter = btn.dataset.rentalSubfilter;
        renderRentalsWorkspace(targetEl, allItems);
      });
    });
  }

  function ensureRentalModal() {
    let modal = document.getElementById("re-rental-modal");
    if (modal) return modal;

    const data = getData();
    modal = document.createElement("div");
    modal.id = "re-rental-modal";
    modal.className = "rental-modal-backdrop hidden";
    modal.innerHTML = `
      <div class="rental-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="rental-modal-title">
        <div class="rental-modal-header">
          <div>
            <h3 id="rental-modal-title" class="text-base font-black text-slate-900">Add Rental Unit / Space</h3>
            <p class="text-xs text-slate-500">Tailored to Kenyan rental workflows — auto-sorted into Residential or Commercial categories.</p>
          </div>
          <button type="button" onclick="window.Store254RentalsAdmin.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100" aria-label="Close rental modal">✕</button>
        </div>

        <form id="rental-unit-form" class="p-5 space-y-4">
          <input type="hidden" id="rental-edit-id" value="" />
          <input type="hidden" id="rental-primary-type" value="residential" />

          <div>
            <label class="label mb-1.5">1. Primary Rental Type *</label>
            <div class="rental-primary-toggle" id="rental-primary-toggle">
              <button type="button" class="rental-primary-btn active" data-primary="residential">
                <div class="text-xs font-black text-slate-900">Residential</div>
                <div class="text-[11px] text-slate-500">Single Room, Bedsitter, 1BR-4BR+, Maisonette</div>
              </button>
              <button type="button" class="rental-primary-btn" data-primary="commercial">
                <div class="text-xs font-black text-slate-900">Commercial</div>
                <div class="text-[11px] text-slate-500">Shops, Stalls, Offices, Godowns, Workshops</div>
              </button>
              <button type="button" class="rental-primary-btn" data-primary="mixed-use">
                <div class="text-xs font-black text-slate-900">Mixed-Use</div>
                <div class="text-[11px] text-slate-500">Ground shops + residential flats above</div>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="label" for="rental-unit-type">House / Commercial Unit Type *</label>
              <select id="rental-unit-type" class="input" required></select>
            </div>
            <div id="rental-facility-wrap" class="hidden">
              <label class="label" for="rental-facility-mode">Single Room Facilities</label>
              <select id="rental-facility-mode" class="input">
                <option value="ensuite">Ensuite (Private Toilet &amp; Shower)</option>
                <option value="shared">Shared Facilities (Bathrooms / Water)</option>
                <option value="self-contained">Self-Contained</option>
              </select>
            </div>
            <div>
              <label class="label" for="rental-title">Listing Title *</label>
              <input id="rental-title" type="text" required class="input" placeholder="e.g. Spacious Bedsitter in Ruaka or Ground Floor Shop in Kenol" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="label" for="rental-location">Estate / Town &amp; County *</label>
              <input id="rental-location" type="text" required class="input" placeholder="e.g. Ruaka, Kiambu or Kenol, Murang'a" />
            </div>
            <div>
              <label class="label" for="rental-landmark">Landmark / Road Proximity</label>
              <input id="rental-landmark" type="text" class="input" placeholder="e.g. 200m off Limuru Rd / Next to Quickmart" />
            </div>
          </div>

          <div class="rental-section-box space-y-3">
            <div class="text-xs font-black uppercase tracking-wider text-slate-700">2. Rental Pricing &amp; Deposit Structure</div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="label" for="rental-pricing-mode">Pricing Mode</label>
                <select id="rental-pricing-mode" class="input">
                  <option value="monthly-ksh">Monthly Rent (KSh)</option>
                  <option value="per-sqft-ksh">Per Sq. Ft. (KSh / sq.ft)</option>
                  <option value="negotiable">Negotiable</option>
                </select>
              </div>
              <div>
                <label class="label" id="rental-rent-label" for="rental-monthly-ksh">Monthly Rent (KSh) *</label>
                <input id="rental-monthly-ksh" type="number" min="500" step="50" required class="input" placeholder="e.g. 12000" />
              </div>
              <div id="rental-sqft-wrap" class="hidden grid grid-cols-2 gap-2">
                <div>
                  <label class="label" for="rental-rate-sqft">Rate / sq.ft</label>
                  <input id="rental-rate-sqft" type="number" min="1" class="input" placeholder="95" />
                </div>
                <div>
                  <label class="label" for="rental-floor-sqft">Area (sq.ft)</label>
                  <input id="rental-floor-sqft" type="number" min="10" class="input" placeholder="1200" />
                </div>
              </div>
              <div>
                <label class="label" for="rental-deposit-structure">Deposit Structure *</label>
                <select id="rental-deposit-structure" class="input">
                  <option value="1-month">1 Month Rent Deposit</option>
                  <option value="2-months">2 Months Rent Deposit</option>
                  <option value="no-deposit">No Deposit Required</option>
                  <option value="water-electricity-deposit">1 Month + Water / Electricity Deposit</option>
                  <option value="custom">Custom Deposit Terms</option>
                </select>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="label" for="rental-utility-deposit">Water / Electricity Deposit (KSh)</label>
                <input id="rental-utility-deposit" type="number" min="0" step="100" class="input" placeholder="e.g. 2500 (optional)" />
              </div>
              <div>
                <label class="label" for="rental-service-charge">Service Charge / Garbage (KSh/mo)</label>
                <input id="rental-service-charge" type="number" min="0" step="50" class="input" placeholder="e.g. 1000 (optional)" />
              </div>
              <div>
                <label class="label" for="rental-deposit-note">Custom Deposit / Lease Note</label>
                <input id="rental-deposit-note" type="text" class="input" placeholder="e.g. Payable in 2 installments" />
              </div>
            </div>
          </div>

          <div class="rental-section-box space-y-3">
            <div class="text-xs font-black uppercase tracking-wider text-slate-700">3. Availability Status &amp; Capacity</div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="label" for="rental-availability">Availability Status *</label>
                <select id="rental-availability" class="input">
                  <option value="vacant-now">Vacant Now (Ready to Move In)</option>
                  <option value="next-month">Available Next Month</option>
                  <option value="units-remaining">Multiple Units Remaining</option>
                  <option value="occupied">Currently Occupied</option>
                </select>
              </div>
              <div id="rental-units-remaining-wrap" class="hidden">
                <label class="label" for="rental-units-remaining">Units Remaining</label>
                <input id="rental-units-remaining" type="number" min="1" max="500" class="input" placeholder="e.g. 3" />
              </div>
              <div id="rental-available-from-wrap" class="hidden">
                <label class="label" for="rental-available-from">Available From</label>
                <input id="rental-available-from" type="text" class="input" placeholder="e.g. 1st Jan / Next Month" />
              </div>
              <div>
                <label class="label" for="rental-parking">Parking Slots</label>
                <input id="rental-parking" type="number" min="0" max="100" class="input" placeholder="e.g. 1" />
              </div>
            </div>
          </div>

          <div>
            <label class="label mb-2">4. Utilities &amp; Compound Amenities</label>
            <div id="rental-utilities-grid" class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              ${data.UTILITY_OPTIONS.map(
                (util) => `
                  <label class="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 cursor-pointer">
                    <input type="checkbox" name="rental-utility" value="${esc(util)}" class="rounded border-slate-300 text-emerald-600" />
                    <span class="font-semibold text-slate-800">${esc(util)}</span>
                  </label>
                `
              ).join("")}
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="label" for="rental-description">Unit Details &amp; House Rules</label>
              <textarea id="rental-description" rows="3" class="input" placeholder="Describe natural lighting, balcony, in-built wardrobes, 24/7 water, transport links..."></textarea>
            </div>
            <div class="space-y-2">
              <label class="label">Unit Photos (Max 5) + Visibility</label>
              <div class="flex items-center gap-2">
                <label class="btn-secondary text-xs cursor-pointer">
                  <span>+ Upload Photos</span>
                  <input id="rental-photo-upload" type="file" accept="image/*" multiple class="hidden" />
                </label>
                <select id="rental-publish-status" class="input text-xs py-1.5 w-auto">
                  <option value="PUBLISHED">Published (Visible on Site)</option>
                  <option value="DRAFT">Draft (Hidden)</option>
                </select>
              </div>
              <div id="rental-photo-strip" class="rental-photo-strip"></div>
              <div id="rental-upload-status" class="text-[11px] text-slate-500"></div>
            </div>
          </div>

          <div id="rental-modal-error" class="hidden rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700"></div>

          <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onclick="window.Store254RentalsAdmin.closeModal()" class="btn-secondary text-xs">Cancel</button>
            <button id="rental-save-btn" type="submit" class="btn-primary text-xs">Save Rental Listing</button>
          </div>
        </form>
      </div>
    `;

    document.body.appendChild(modal);

    // Wire events
    modal.querySelectorAll("#rental-primary-toggle .rental-primary-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        setPrimaryTypeInModal(btn.dataset.primary);
      });
    });

    document.getElementById("rental-unit-type")?.addEventListener("change", syncUnitConditionalFields);
    document.getElementById("rental-pricing-mode")?.addEventListener("change", syncPricingConditionalFields);
    document.getElementById("rental-availability")?.addEventListener("change", syncAvailabilityConditionalFields);
    document.getElementById("rental-rate-sqft")?.addEventListener("input", maybeComputeSqFtMonthly);
    document.getElementById("rental-floor-sqft")?.addEventListener("input", maybeComputeSqFtMonthly);
    document.getElementById("rental-photo-upload")?.addEventListener("change", handlePhotoUpload);
    document.getElementById("rental-unit-form")?.addEventListener("submit", handleSaveRentalForm);

    modal.addEventListener("click", (ev) => {
      if (ev.target === modal) closeModal();
    });

    return modal;
  }

  function setPrimaryTypeInModal(primaryType, selectedUnitType = null) {
    const type = primaryType === "commercial" || primaryType === "mixed-use" ? primaryType : "residential";
    const hidden = document.getElementById("rental-primary-type");
    if (hidden) hidden.value = type;

    document.querySelectorAll("#rental-primary-toggle .rental-primary-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.primary === type);
    });

    const data = getData();
    const select = document.getElementById("rental-unit-type");
    if (!select) return;

    let options = [];
    if (type === "commercial") {
      options = data.COMMERCIAL_UNIT_OPTIONS;
    } else if (type === "mixed-use") {
      options = [...data.COMMERCIAL_UNIT_OPTIONS, ...data.RESIDENTIAL_UNIT_OPTIONS];
    } else {
      options = data.RESIDENTIAL_UNIT_OPTIONS;
    }

    select.innerHTML = options
      .map((opt) => `<option value="${esc(opt.value)}">${esc(opt.label)}</option>`)
      .join("");

    if (selectedUnitType && options.some((o) => o.value === selectedUnitType)) {
      select.value = selectedUnitType;
    }
    syncUnitConditionalFields();
  }

  function syncUnitConditionalFields() {
    const unitType = document.getElementById("rental-unit-type")?.value || "";
    const facilityWrap = document.getElementById("rental-facility-wrap");
    if (facilityWrap) {
      const isSingle = unitType === "single-room-shared" || unitType === "single-room-ensuite";
      facilityWrap.classList.toggle("hidden", !isSingle);
      const facilitySel = document.getElementById("rental-facility-mode");
      if (facilitySel) {
        if (unitType === "single-room-shared") facilitySel.value = "shared";
        else if (unitType === "single-room-ensuite") facilitySel.value = "ensuite";
      }
    }
  }

  function syncPricingConditionalFields() {
    const mode = document.getElementById("rental-pricing-mode")?.value || "monthly-ksh";
    const sqftWrap = document.getElementById("rental-sqft-wrap");
    const rentLabel = document.getElementById("rental-rent-label");
    if (sqftWrap) sqftWrap.classList.toggle("hidden", mode !== "per-sqft-ksh");
    if (rentLabel) {
      rentLabel.textContent =
        mode === "negotiable"
          ? "Starting / Guide Monthly Rent (KSh) *"
          : mode === "per-sqft-ksh"
            ? "Estimated Total Monthly Rent (KSh) *"
            : "Monthly Rent (KSh) *";
    }
  }

  function maybeComputeSqFtMonthly() {
    const mode = document.getElementById("rental-pricing-mode")?.value;
    if (mode !== "per-sqft-ksh") return;
    const rate = Number(document.getElementById("rental-rate-sqft")?.value || 0);
    const area = Number(document.getElementById("rental-floor-sqft")?.value || 0);
    if (rate > 0 && area > 0) {
      const rentEl = document.getElementById("rental-monthly-ksh");
      if (rentEl) rentEl.value = String(Math.round(rate * area));
    }
  }

  function syncAvailabilityConditionalFields() {
    const avail = document.getElementById("rental-availability")?.value || "vacant-now";
    document.getElementById("rental-units-remaining-wrap")?.classList.toggle("hidden", avail !== "units-remaining");
    document.getElementById("rental-available-from-wrap")?.classList.toggle("hidden", avail !== "next-month");
  }

  function renderModalPhotos() {
    const strip = document.getElementById("rental-photo-strip");
    if (!strip) return;
    strip.innerHTML = STATE.modalImages
      .map(
        (url, idx) => `
          <div class="rental-photo-thumb">
            <img src="${esc(url)}" alt="Unit photo ${idx + 1}" />
            <button type="button" class="rental-photo-remove" onclick="window.Store254RentalsAdmin.removeModalPhoto(${idx})" title="Remove">×</button>
          </div>
        `
      )
      .join("");
  }

  async function handlePhotoUpload(ev) {
    const files = Array.from(ev.target?.files || []);
    ev.target.value = "";
    if (!files.length) return;

    const statusEl = document.getElementById("rental-upload-status");
    const slotsLeft = Math.max(0, 5 - STATE.modalImages.length);
    const batch = files.slice(0, slotsLeft);
    if (!batch.length) {
      if (statusEl) statusEl.textContent = "Maximum 5 photos reached.";
      return;
    }

    if (statusEl) statusEl.textContent = "Uploading optimized photos...";
    for (const rawFile of batch) {
      let uploadFile = rawFile;
      if (global.StoreMediaOptimizer?.optimizeImageFileForUpload) {
        try {
          const opt = await global.StoreMediaOptimizer.optimizeImageFileForUpload(rawFile, "product");
          const candidate = opt && opt.file ? opt.file : opt;
          if (candidate instanceof Blob) uploadFile = candidate;
        } catch {
          uploadFile = rawFile;
        }
      }
      const fd = new FormData();
      fd.append("file", uploadFile);
      const res = await global.apiFetch("/store/settings/media", {
        method: "POST",
        body: fd,
        isFormData: true,
      });
      const url = res?.data?.data?.url || res?.data?.url;
      if (res.ok && url) {
        STATE.modalImages.push(url);
      }
    }
    if (statusEl) statusEl.textContent = `${STATE.modalImages.length}/5 photo(s) ready.`;
    renderModalPhotos();
  }

  function openModal(itemId = null, preset = null) {
    const modal = ensureRentalModal();
    const errEl = document.getElementById("rental-modal-error");
    if (errEl) errEl.classList.add("hidden");

    const all = Array.isArray(global.allProducts) ? global.allProducts : [];
    const existing = itemId ? all.find((p) => p.id === itemId) : null;
    STATE.editingId = existing ? existing.id : null;
    document.getElementById("rental-edit-id").value = STATE.editingId || "";

    const titleHeading = document.getElementById("rental-modal-title");
    if (titleHeading) {
      titleHeading.textContent = existing ? "Edit Rental Unit / Space" : "Add Rental Unit / Space";
    }

    if (existing) {
      const d = getRentalItemDetails(existing);
      setPrimaryTypeInModal(d.primaryType, d.unitType);
      document.getElementById("rental-title").value = existing.title || "";
      document.getElementById("rental-location").value = d.locationText || "";
      document.getElementById("rental-landmark").value = d.landmark || "";
      document.getElementById("rental-pricing-mode").value = d.pricingMode || "monthly-ksh";
      document.getElementById("rental-monthly-ksh").value = String(d.monthlyRent || "");
      document.getElementById("rental-rate-sqft").value = d.ratePerSqFtKsh ? String(d.ratePerSqFtKsh) : "";
      document.getElementById("rental-floor-sqft").value = d.floorAreaSqFt ? String(d.floorAreaSqFt) : "";
      document.getElementById("rental-deposit-structure").value = d.depositStructure || "1-month";
      document.getElementById("rental-utility-deposit").value = d.utilityDepositKsh ? String(d.utilityDepositKsh) : "";
      document.getElementById("rental-service-charge").value = d.serviceChargeKsh ? String(d.serviceChargeKsh) : "";
      document.getElementById("rental-deposit-note").value = d.rental.depositCustomNote || "";
      document.getElementById("rental-availability").value = d.availabilityStatus || "vacant-now";
      document.getElementById("rental-units-remaining").value = d.unitsRemaining ? String(d.unitsRemaining) : "";
      document.getElementById("rental-available-from").value = d.availableFrom || "";
      document.getElementById("rental-parking").value = d.parkingSlots ? String(d.parkingSlots) : "";
      document.getElementById("rental-description").value = existing.description || "";
      document.getElementById("rental-publish-status").value = existing.status || "PUBLISHED";
      if (d.facilityMode && document.getElementById("rental-facility-mode")) {
        document.getElementById("rental-facility-mode").value = d.facilityMode;
      }
      const utilSet = new Set(d.utilities);
      document.querySelectorAll('input[name="rental-utility"]').forEach((cb) => {
        cb.checked = utilSet.has(cb.value);
      });
      STATE.modalImages = Array.isArray(existing.images) ? existing.images.slice(0, 5) : [];
    } else {
      const defPrimary = preset?.primaryType || "residential";
      setPrimaryTypeInModal(defPrimary, preset?.unitType || null);
      document.getElementById("rental-unit-form").reset();
      document.getElementById("rental-edit-id").value = "";
      setPrimaryTypeInModal(defPrimary, preset?.unitType || null);
      document.getElementById("rental-pricing-mode").value = "monthly-ksh";
      document.getElementById("rental-deposit-structure").value = "1-month";
      document.getElementById("rental-availability").value = "vacant-now";
      document.getElementById("rental-publish-status").value = "PUBLISHED";
      document.querySelectorAll('input[name="rental-utility"]').forEach((cb) => {
        cb.checked = cb.value === "Prepaid Electricity Tokens" || cb.value === "Piped Council Water";
      });
      STATE.modalImages = [];
    }

    document.getElementById("rental-upload-status").textContent = `${STATE.modalImages.length}/5 photo(s) attached.`;
    renderModalPhotos();
    syncUnitConditionalFields();
    syncPricingConditionalFields();
    syncAvailabilityConditionalFields();

    modal.classList.remove("hidden");
  }

  function closeModal() {
    const modal = document.getElementById("re-rental-modal");
    if (modal) modal.classList.add("hidden");
  }

  function inferBedroomsForUnitType(unitType) {
    if (unitType === "bedsitter" || unitType.startsWith("single-room") || unitType === "double-room" || unitType === "sq") return 0;
    if (unitType === "1br") return 1;
    if (unitType === "2br") return 2;
    if (unitType === "3br") return 3;
    if (unitType === "4br-plus" || unitType === "maisonette" || unitType === "townhouse") return 4;
    if (unitType === "bungalow") return 3;
    return undefined;
  }

  async function handleSaveRentalForm(ev) {
    ev.preventDefault();
    const errEl = document.getElementById("rental-modal-error");
    const saveBtn = document.getElementById("rental-save-btn");
    errEl.classList.add("hidden");

    const title = (document.getElementById("rental-title")?.value || "").trim();
    const location = (document.getElementById("rental-location")?.value || "").trim();
    const landmarkDistance = (document.getElementById("rental-landmark")?.value || "").trim();
    const primaryType = document.getElementById("rental-primary-type")?.value || "residential";
    const unitType = document.getElementById("rental-unit-type")?.value || "bedsitter";
    const pricingMode = document.getElementById("rental-pricing-mode")?.value || "monthly-ksh";
    const monthlyRentKsh = parseInt(document.getElementById("rental-monthly-ksh")?.value || "0", 10);

    if (!title || !location || !Number.isFinite(monthlyRentKsh) || monthlyRentKsh < 100) {
      errEl.textContent = "Please fill Title, Estate/Town Location, and Monthly Rent (KSh).";
      errEl.classList.remove("hidden");
      return;
    }

    const depositStructure = document.getElementById("rental-deposit-structure")?.value || "1-month";
    const utilityDepositKsh = parseInt(document.getElementById("rental-utility-deposit")?.value || "0", 10) || 0;
    const serviceChargeKsh = parseInt(document.getElementById("rental-service-charge")?.value || "0", 10) || 0;
    const depositCustomNote = (document.getElementById("rental-deposit-note")?.value || "").trim();
    const ratePerSqFtKsh = parseInt(document.getElementById("rental-rate-sqft")?.value || "0", 10) || undefined;
    const floorAreaSqFt = parseInt(document.getElementById("rental-floor-sqft")?.value || "0", 10) || undefined;
    const availabilityStatus = document.getElementById("rental-availability")?.value || "vacant-now";
    const unitsRemaining =
      availabilityStatus === "units-remaining"
        ? Math.max(1, parseInt(document.getElementById("rental-units-remaining")?.value || "1", 10) || 1)
        : undefined;
    const availableFrom =
      availabilityStatus === "next-month"
        ? (document.getElementById("rental-available-from")?.value || "").trim() || "Next Month"
        : undefined;
    const parkingSlots = parseInt(document.getElementById("rental-parking")?.value || "0", 10) || 0;
    const facilityMode =
      unitType === "single-room-shared" || unitType === "single-room-ensuite"
        ? document.getElementById("rental-facility-mode")?.value || "ensuite"
        : undefined;

    const utilities = Array.from(document.querySelectorAll('input[name="rental-utility"]:checked')).map((cb) => cb.value);

    const depositAmountKsh =
      depositStructure === "no-deposit"
        ? 0
        : depositStructure === "2-months"
          ? monthlyRentKsh * 2
          : monthlyRentKsh;

    const bedrooms = inferBedroomsForUnitType(unitType);
    const attributes = {
      location,
      ...(bedrooms !== undefined ? { bedrooms } : {}),
      ...(parkingSlots > 0 ? { parking: parkingSlots } : {}),
      ...(floorAreaSqFt ? { area_sqm: Math.round(floorAreaSqFt * 0.0929) } : {}),
      ...(utilities.length ? { amenities: utilities } : {}),
    };

    const reCategory =
      primaryType === "commercial"
        ? "commercial"
        : ["bedsitter", "1br", "2br", "3br", "4br-plus", "single-room-shared", "single-room-ensuite", "double-room"].includes(unitType)
          ? "apartment"
          : "house";

    const payload = {
      title,
      description: (document.getElementById("rental-description")?.value || "").trim() || undefined,
      basePrice: monthlyRentKsh,
      stockQuantity: unitsRemaining || 1,
      trackInventory: false,
      itemType: "PHYSICAL",
      status: document.getElementById("rental-publish-status")?.value || "PUBLISHED",
      categoryId: null, // Auto-resolved on backend via resolveAutoCategoryForListing
      images: STATE.modalImages.slice(0, 5),
      attributes,
      metadata: {
        rental: {
          primaryType,
          unitType,
          pricingMode,
          monthlyRentKsh,
          ...(ratePerSqFtKsh ? { ratePerSqFtKsh } : {}),
          ...(floorAreaSqFt ? { floorAreaSqFt } : {}),
          depositStructure,
          depositAmountKsh,
          ...(utilityDepositKsh > 0 ? { utilityDepositKsh } : {}),
          ...(serviceChargeKsh > 0 ? { serviceChargeKsh } : {}),
          ...(depositCustomNote ? { depositCustomNote } : {}),
          availabilityStatus,
          ...(unitsRemaining ? { unitsRemaining } : {}),
          ...(availableFrom ? { availableFrom } : {}),
          utilities,
          ...(parkingSlots > 0 ? { parkingSlots } : {}),
          ...(facilityMode ? { facilityMode } : {}),
          ...(landmarkDistance ? { landmarkDistance } : {}),
        },
        realEstate: {
          transactionType: "rent",
          category: reCategory,
          status: availabilityStatus === "occupied" ? "reserved" : "available",
          period: "month",
          deposit: depositAmountKsh,
          ...(serviceChargeKsh > 0 ? { serviceCharge: serviceChargeKsh } : {}),
          ...(landmarkDistance ? { landmarkDistance } : {}),
        },
      },
    };

    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";

    const res = STATE.editingId
      ? await global.apiFetch(`/items/${encodeURIComponent(STATE.editingId)}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        })
      : await global.apiFetch("/items", {
          method: "POST",
          body: JSON.stringify(payload),
        });

    saveBtn.disabled = false;
    saveBtn.textContent = "Save Rental Listing";

    if (!res.ok) {
      errEl.textContent =
        (typeof global.apiErrorMessage === "function"
          ? global.apiErrorMessage(res, "Failed to save rental listing.")
          : res?.data?.error?.message) || "Failed to save rental listing.";
      errEl.classList.remove("hidden");
      return;
    }

    closeModal();
    if (typeof global.showToast === "function") {
      global.showToast(STATE.editingId ? "Rental unit updated!" : "Rental unit published & auto-categorized!");
    }
    if (typeof global.loadProducts === "function") {
      await global.loadProducts();
    }
    if (global.Store254RealEstateAdmin?.refreshDashboard) {
      await global.Store254RealEstateAdmin.refreshDashboard();
    } else if (STATE.initialized) {
      await refreshDashboard();
    }
  }

  function applyStandaloneRentalsBranding(tenant) {
    STATE.tenant = tenant || STATE.tenant;
    const primary = tenant?.settings?.primaryColor || "#0d9488";
    document.documentElement.style.setProperty("--re-admin-primary", primary);

    const navReplacements = [
      ["#nav-dashboard", "layout-dashboard", "Rentals Overview"],
      ["#nav-products", "building-2", "Rental Units"],
      ["#nav-categories", "sparkles", "Auto Categories"],
    ];
    for (const [sel, icon, label] of navReplacements) {
      const el = document.querySelector(sel);
      if (el) el.innerHTML = `<i data-lucide="${icon}" class="w-4 h-4"></i> ${esc(label)}`;
    }
    for (const hideId of [
      "sidebar-settings-heading",
      "nav-settings",
      "nav-payments",
      "mobile-quick-settings",
      "mobile-menu-settings",
      "mobile-menu-payments",
    ]) {
      document.getElementById(hideId)?.classList.add("hidden");
    }
    const headerAdd = document.getElementById("header-add-product");
    if (headerAdd) {
      headerAdd.innerHTML = '<i data-lucide="plus" class="w-4 h-4"></i><span>Add Rental Unit</span>';
      headerAdd.onclick = () => openModal(null);
    }
  }

  function renderRentalsTableOverride(products) {
    const pageProducts = document.getElementById("page-products");
    if (!pageProducts) return false;
    let host = document.getElementById("rentals-dedicated-workspace");
    const tableCard = pageProducts.querySelector(".bg-white.rounded-2xl");
    if (!host) {
      host = document.createElement("div");
      host.id = "rentals-dedicated-workspace";
      pageProducts.appendChild(host);
    }
    if (tableCard) tableCard.classList.add("hidden");
    host.classList.remove("hidden");
    renderRentalsWorkspace(host, Array.isArray(global.allProducts) ? global.allProducts : products);
    return true;
  }

  async function refreshDashboard() {
    if (global.Store254RealEstateAdmin && document.documentElement.getAttribute("data-admin-workspace") === "real-estate") {
      return;
    }
    const all = Array.isArray(global.allProducts) ? global.allProducts : [];
    const data = getData();
    const rentals = all.filter((i) => data.isStoreItemRental(i));
    const vacant = rentals.filter((i) => {
      const st = getRentalItemDetails(i).availabilityStatus;
      return st === "vacant-now" || st === "units-remaining";
    }).length;
    const resCount = rentals.filter((i) => getRentalItemDetails(i).primaryType === "residential").length;
    const commCount = rentals.filter((i) => getRentalItemDetails(i).primaryType === "commercial").length;

    const inqRes = await global.apiFetch("/store/inquiries");
    STATE.inquiries = inqRes.ok && Array.isArray(inqRes.data?.data) ? inqRes.data.data : [];

    const setStat = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };
    setStat("stat-products", rentals.length);
    setStat("stat-orders", STATE.inquiries.length);
    setStat("stat-pending", vacant);
    setStat("stat-revenue", `${resCount} Res · ${commCount} Comm`);
    if (global.currentPage === "orders") {
      renderInquiriesPage();
    }
  }

  function renderInquiriesPage() {
    const pageOrders = document.getElementById("page-orders");
    if (!pageOrders) return;
    if (!STATE.inquiries.length) {
      pageOrders.innerHTML =
        '<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-400">No viewing requests or tenant inquiries yet. Requests submitted on your Rentals site appear here automatically.</div>';
      return;
    }
    pageOrders.innerHTML = STATE.inquiries
      .map((inq) => {
        let digits = String(inq.customerPhone || "").replace(/\D/g, "");
        if (digits.startsWith("0") && digits.length === 10) digits = `254${digits.slice(1)}`;
        const waHref = digits
          ? `https://wa.me/${digits}?text=${encodeURIComponent(`Hi ${inq.customerName}, following up from ${STATE.tenant?.name || "our rentals office"} regarding your viewing inquiry${inq.itemTitle ? ` for ${inq.itemTitle}` : ""}.`)}`
          : "";
        return `
          <div class="bg-white rounded-xl border border-slate-200 p-4 mb-2.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <strong class="text-sm text-slate-900">${esc(inq.customerName)}</strong>
                <span class="rental-badge primary-res">${esc(String(inq.inquiryType || "SITE_VISIT").replace(/_/g, " "))}</span>
                <span class="text-xs text-slate-500">${esc(inq.customerPhone)}</span>
              </div>
              <div class="text-xs text-slate-600 mt-1">
                ${inq.itemTitle ? `<strong>Unit:</strong> ${esc(inq.itemTitle)} · ` : ""}
                ${inq.preferredDate ? `<strong>Preferred Viewing:</strong> ${esc(inq.preferredDate)} ${esc(inq.preferredTime || "")}` : ""}
                ${inq.preferredLocation ? ` · <strong>Area:</strong> ${esc(inq.preferredLocation)}` : ""}
              </div>
            </div>
            <div class="flex items-center gap-2">
              <a href="tel:${esc(inq.customerPhone)}" class="btn-secondary text-xs">Call</a>
              ${waHref ? `<a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="btn-secondary text-xs" style="color:#047857">WhatsApp</a>` : ""}
            </div>
          </div>
        `;
      })
      .join("");
  }

  async function init(tenant) {
    STATE.tenant = tenant;
    STATE.initialized = true;
    applyStandaloneRentalsBranding(tenant);
    await refreshDashboard();
    if (global.lucide?.createIcons) global.lucide.createIcons();
  }

  global.Store254RentalsAdmin = {
    PAGE_TEXT,
    init,
    refreshDashboard,
    renderInquiriesPage,
    renderRentalsWorkspace,
    renderRentalsTableOverride,
    openModal,
    closeModal,
    removeModalPhoto: (idx) => {
      STATE.modalImages.splice(idx, 1);
      renderModalPhotos();
    },
    getRentalItemDetails,
  };
})(typeof window !== "undefined" ? window : globalThis);
