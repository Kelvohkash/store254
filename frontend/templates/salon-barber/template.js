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

  function money(n) {
    const num = Number(n || 0);
    if (!Number.isFinite(num) || num <= 0) return "Price on Request";
    return `KES ${num.toLocaleString("en-KE")}`;
  }

  function waLink(phone, text) {
    const raw = String(phone || "").trim();
    if (!raw) return "";
    let base = raw;
    if (!/^https?:\/\//i.test(raw)) {
      let digits = raw.replace(/\D/g, "");
      if (digits.startsWith("0") && digits.length === 10) digits = `254${digits.slice(1)}`;
      if (!digits) return "";
      base = `https://wa.me/${digits}`;
    }
    try {
      const u = new URL(base);
      if (text) u.searchParams.set("text", text);
      return u.href;
    } catch {
      return "";
    }
  }

  class Store254SalonApp {
    constructor(options) {
      this.mountEl = options.mountEl;
      this.store = options.store || {};
      this.services = Array.isArray(options.services) ? options.services : [];
      this.isPreview = Boolean(options.isPreview);
      this.onColorChange = options.onColorChange || null;
      this.state = {
        category: "all",
        query: "",
        minPrice: "",
        maxPrice: "",
        sort: "featured",
        activeId: null,
        pastHero: false,
      };
      this._onScroll = null;
    }

    get categories() {
      return ["all", ...new Set(this.services.map((s) => s.categoryLabel).filter(Boolean))];
    }

    get filtered() {
      const s = this.state;
      const q = s.query.trim().toLowerCase();
      const min = Number(s.minPrice) || 0;
      const max = Number(s.maxPrice) || 0;
      const list = this.services.filter((item) => {
        if (s.category !== "all" && item.categoryLabel !== s.category) return false;
        const hay = `${item.title} ${item.description || ""} ${item.categoryLabel} ${item.staff || ""}`.toLowerCase();
        if (q && !hay.includes(q)) return false;
        if (min > 0 && Number(item.price) < min) return false;
        if (max > 0 && Number(item.price) > max) return false;
        return true;
      });
      return list.sort((a, b) => {
        if (s.sort === "price_asc") return Number(a.price) - Number(b.price);
        if (s.sort === "price_desc") return Number(b.price) - Number(a.price);
        if (s.sort === "newest") return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
        return Number(b.available !== false) - Number(a.available !== false);
      });
    }

    applyTheme(root) {
      const accent = this.store.theme?.primary || "#8b3fa5";
      root.style.setProperty("--t-primary", accent);
      root.style.setProperty("--t-primary-soft", `${accent}1a`);
      root.style.setProperty("--t-accent", this.store.theme?.accent || accent);
    }

    render() {
      if (!this.mountEl) return;
      this.applyTheme(this.mountEl);
      const items = this.filtered;
      const wa = waLink(
        this.store.contact?.whatsapp || this.store.contact?.phone,
        `Hi ${this.store.name}, I'd like to book an appointment.`
      );
      this.mountEl.className = "sb-template-root";
      this.mountEl.innerHTML = `
        ${this.headerHtml(wa)}
        ${this.heroHtml()}
        ${this.trustHtml()}
        ${this.gridHtml(items)}
        ${this.staffHtml()}
        ${this.aboutHtml()}
        ${this.footerHtml(wa)}
        ${wa ? `<a class="sb-floating-wa" href="${esc(wa)}" target="_blank" rel="noopener">💬 Book on WhatsApp</a>` : ""}
        ${this.mobileBar(wa)}
        ${this.modalsHtml()}
      `;
      this.bind();
    }

    headerHtml(wa) {
      return `
        <header class="sb-header ${this.state.pastHero ? "is-past-hero" : ""}">
          <div class="sb-container sb-header-inner">
            <a class="sb-brand" href="#sb-top">
              <span class="sb-brand-logo">${esc((this.store.name || "Z").slice(0, 1).toUpperCase())}</span>
              <span class="sb-brand-text">
                <span class="sb-brand-name">${esc(this.store.name)}</span>
                <span class="sb-brand-sub">${esc(this.store.tagline)}</span>
              </span>
            </a>
            <div class="sb-header-actions">
              ${wa ? `<a class="sb-btn-secondary" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
              <button type="button" class="sb-btn-primary" data-sb-book>Book an Appointment</button>
            </div>
          </div>
        </header>`;
    }

    heroHtml() {
      const bg = this.store.heroBannerUrl
        ? `style="background-image:url('${esc(this.store.heroBannerUrl)}')"`
        : "";
      return `
        <section id="sb-top" class="sb-hero">
          <div class="sb-hero-bg" ${bg}></div>
          <div class="sb-hero-overlay"></div>
          <div class="sb-container sb-hero-content">
            <h1 class="sb-hero-title">${esc(this.store.tagline)}</h1>
            <p class="sb-hero-sub">${esc(this.store.description || "")}</p>
            <form class="sb-search" data-sb-search>
              <label class="sb-field"><span>Service</span>
                <select data-sb-category>
                  ${this.categories.map((c) => `<option value="${esc(c)}" ${c === "all" ? "selected" : ""}>${esc(c === "all" ? "All Services" : c)}</option>`).join("")}
                </select>
              </label>
              <label class="sb-field"><span>Search</span>
                <input data-sb-query type="search" placeholder="e.g. kinyozi, braids, nails" />
              </label>
              <label class="sb-field"><span>Min KES</span><input data-sb-min type="number" min="0" step="50" placeholder="0" /></label>
              <label class="sb-field"><span>Max KES</span><input data-sb-max type="number" min="0" step="50" placeholder="5000" /></label>
              <button class="sb-btn-primary" type="submit">Find a Service</button>
            </form>
          </div>
        </section>`;
    }

    trustHtml() {
      const trust = this.store.templateConfig?.trustSignals || {};
      const items = [
        trust.hygieneSterilized !== false && "Sterilised & Hygiene-First",
        trust.walkInsWelcome !== false && "Walk-Ins Welcome",
        trust.mpesaTillReady !== false && "M-Pesa Till Ready",
        this.store.templateConfig?.homeServiceAvailable && "Home Service Available",
      ].filter(Boolean);
      return `<section class="sb-trust"><div class="sb-container sb-trust-grid">${items
        .map((t) => `<div class="sb-trust-item"><span>✓</span><strong>${esc(t)}</strong></div>`)
        .join("")}</div></section>`;
    }

    gridHtml(items) {
      return `
        <section class="sb-section">
          <div class="sb-container">
            <div class="sb-section-head">
              <div>
                <h2 class="sb-section-title">Services &amp; Prices</h2>
                <p class="sb-section-sub">Showing ${items.length} service${items.length === 1 ? "" : "s"}</p>
              </div>
              <label class="sb-field sb-inline"><span>Sort</span>
                <select data-sb-sort>
                  <option value="featured">Featured</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                </select>
              </label>
            </div>
            <div class="sb-filters">
              ${this.categories.filter((c) => c !== "all").map((c) => `<button type="button" class="sb-pill ${this.state.category === c ? "is-active" : ""}" data-sb-cat="${esc(c)}">${esc(c)}</button>`).join("")}
            </div>
            ${
              items.length
                ? `<div class="sb-grid">${items.map((item) => this.cardHtml(item)).join("")}</div>`
                : `<div class="sb-panel sb-empty"><h3>No services match those filters</h3><p>Try widening your search or message us directly.</p><button type="button" class="sb-btn-primary" data-sb-reset>Show All</button></div>`
            }
          </div>
        </section>`;
    }

    cardHtml(item) {
      const img = item.media?.images?.[0] || "";
      const wa = waLink(
        this.store.contact?.whatsapp || this.store.contact?.phone,
        `Hi ${this.store.name}, I'd like to book "${item.title}".`
      );
      return `
        <article class="sb-card">
          <div class="sb-card-media" data-sb-open="${esc(item.id)}">
            ${img ? `<img src="${esc(img)}" alt="${esc(item.title)}" loading="lazy" />` : ""}
            ${item.badge ? `<span class="sb-ribbon">${esc(item.badge)}</span>` : ""}
          </div>
          <div class="sb-card-body">
            <div class="sb-card-row">
              <span class="sb-price">${money(item.price)}</span>
              <span class="sb-chip">${item.durationMin || 45} min</span>
            </div>
            <h3 class="sb-card-title" data-sb-open="${esc(item.id)}">${esc(item.title)}</h3>
            <p class="sb-card-cat">${esc(item.categoryLabel || "")}</p>
            <div class="sb-chips">
              ${item.staff ? `<span class="sb-chip">with ${esc(item.staff)}</span>` : ""}
              ${(item.specialties || []).slice(0, 2).map((s) => `<span class="sb-chip">${esc(s)}</span>`).join("")}
            </div>
            <div class="sb-card-actions">
              <button type="button" class="sb-btn-primary" data-sb-open="${esc(item.id)}">Book / Details</button>
              ${wa ? `<a class="sb-btn-wa" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
            </div>
          </div>
        </article>`;
    }

    staffHtml() {
      const staff = Array.isArray(this.store.templateConfig?.staff) ? this.store.templateConfig.staff : [];
      if (!staff.length) return "";
      return `
        <section class="sb-section sb-staff">
          <div class="sb-container">
            <div class="sb-section-head">
              <div><h2 class="sb-section-title">Meet the Team</h2><p class="sb-section-sub">Specialists behind your chair</p></div>
            </div>
            <div class="sb-staff-grid">
              ${staff.map((person) => `
                <div class="sb-staff-card">
                  <img src="${esc(person.avatarUrl || "")}" alt="${esc(person.name)}" loading="lazy" />
                  <h3>${esc(person.name)}</h3>
                  <p class="sb-card-cat">${esc(person.role || "Stylist")}</p>
                  <p class="sb-muted">${esc(person.bio || "")}</p>
                </div>`).join("")}
            </div>
          </div>
        </section>`;
    }

    aboutHtml() {
      const contact = this.store.contact || {};
      return `
        <section class="sb-section sb-about">
          <div class="sb-container sb-two-col">
            <div class="sb-panel">
              <h2 class="sb-section-title">About ${esc(this.store.name)}</h2>
              <p class="sb-muted">${esc(this.store.description || "")}</p>
              <div class="sb-facts">
                <div><strong>${this.store.templateConfig?.homeServiceAvailable ? "10+" : "5+"}</strong><span>Years<br>Experience</span></div>
                <div><strong>200+</strong><span>Happy<br>Clients</span></div>
                <div><strong>100%</strong><span>Hygiene<br>Standards</span></div>
              </div>
              <div class="sb-contact-box">
                ${contact.phone ? `<span>📞 ${esc(contact.phone)}</span>` : ""}
                ${contact.email ? `<span>✉️ ${esc(contact.email)}</span>` : ""}
                ${contact.address ? `<span>📍 ${esc(contact.address)}</span>` : ""}
                ${contact.hours ? `<span>🕒 ${esc(contact.hours)}</span>` : ""}
              </div>
            </div>
            <div class="sb-panel">
              <h2 class="sb-section-title">Book Your Slot</h2>
              <p class="sb-muted">Pick a service and time; we'll confirm by WhatsApp or call. Walk-ins welcome when the chair is free.</p>
              <form data-sb-lead class="sb-form">
                <div class="sb-form-row">
                  <label class="sb-field"><span>Your Name *</span><input required data-sb-name /></label>
                  <label class="sb-field"><span>Phone / WhatsApp *</span><input required data-sb-phone type="tel" /></label>
                </div>
                <div class="sb-form-row">
                  <label class="sb-field"><span>Service *</span><input required data-sb-service placeholder="e.g. Kinyozi - Haircut" /></label>
                  <label class="sb-field"><span>Preferred date</span><input type="date" data-sb-date /></label>
                </div>
                <label class="sb-field"><span>Notes / preferred specialist</span><input data-sb-need placeholder="e.g. braids, leave-in conditioner" /></label>
                <div data-sb-feedback class="sb-feedback" hidden></div>
                <button class="sb-btn-primary" type="submit">Send Booking Request</button>
              </form>
            </div>
          </div>
        </section>`;
    }

    footerHtml(wa) {
      const contact = this.store.contact || {};
      return `
        <footer class="sb-footer">
          <div class="sb-container sb-footer-grid">
            <div>
              <h3 class="sb-footer-title">${esc(this.store.name)}</h3>
              <p class="sb-footer-muted">${esc(this.store.description || this.store.tagline)}</p>
              ${this.isPreview ? `<span class="sb-pill">Powered by Store254</span>` : `<a class="sb-admin-link" href="/admin.html">Store Admin ↗</a>`}
            </div>
            <div>
              <h4 class="sb-footer-title">Visit / Contact</h4>
              <div class="sb-footer-muted">
                ${contact.phone ? `<span>📞 ${esc(contact.phone)}</span>` : ""}
                ${contact.email ? `<span>✉️ ${esc(contact.email)}</span>` : ""}
                ${contact.address ? `<span>📍 ${esc(contact.address)}</span>` : ""}
                ${contact.hours ? `<span>🕒 ${esc(contact.hours)}</span>` : ""}
              </div>
            </div>
            ${this.isPreview ? `<div><h4 class="sb-footer-title">Colours</h4><div class="sb-swatches">${(global.Store254Templates?.COLOR_OPTIONS || []).map((c) => `<button type="button" class="sb-swatch" data-sb-color="${esc(c.hex)}" style="background:${esc(c.hex)}" aria-label="${esc(c.label)}"></button>`).join("")}</div></div>` : ""}
          </div>
          <div class="sb-container sb-copyright">© ${new Date().getFullYear()} ${esc(this.store.name)} · Store254</div>
        </footer>`;
    }

    mobileBar(wa) {
      return `
        <div class="sb-mobile-bar">
          <button type="button" class="sb-btn-secondary" data-sb-book>Book</button>
          ${wa ? `<a class="sb-btn-wa" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
          <button type="button" class="sb-btn-primary" data-sb-book>Book</button>
        </div>`;
    }

    modalsHtml() {
      return `
        <div id="sb-detail" class="sb-modal hidden" role="dialog" aria-modal="true"><div class="sb-modal-panel" data-sb-panel></div></div>
        <div id="sb-booking" class="sb-modal hidden" role="dialog" aria-modal="true"><div class="sb-modal-panel is-narrow" data-sb-booking-panel></div></div>`;
    }

    openItem(id) {
      const item = this.services.find((s) => s.id === id);
      if (!item) return;
      this.state.activeId = item.id;
      this.renderDetail(item);
      this.mountEl.querySelector("#sb-detail")?.classList.remove("hidden");
    }

    renderDetail(item) {
      const panel = this.mountEl.querySelector("[data-sb-panel]");
      if (!panel) return;
      const img = item.media?.images?.[0] || "";
      const wa = waLink(this.store.contact?.whatsapp || this.store.contact?.phone, `Hi ${this.store.name}, I'd like to book "${item.title}".`);
      panel.innerHTML = `
        <div class="sb-modal-head">
          <div><span class="sb-eyebrow">${esc(item.categoryLabel || "")}</span><h2 class="sb-modal-title">${esc(item.title)}</h2></div>
          <button type="button" class="sb-close" data-sb-close>✕</button>
        </div>
        <div class="sb-detail-grid">
          <div>
            <div class="sb-gallery">${img ? `<img src="${esc(img)}" alt="${esc(item.title)}" />` : ""}</div>
            <p class="sb-muted" style="margin-top:1rem">${esc(item.description || "")}</p>
            <div class="sb-chips" style="margin-top:0.9rem">
              <span class="sb-chip">${item.durationMin || 45} mins</span>
              ${item.staff ? `<span class="sb-chip">${esc(item.staff)}</span>` : ""}
              ${(item.aftercareNote ? `<span class="sb-chip">Aftercare: ${esc(item.aftercareNote)}</span>` : "")}
            </div>
          </div>
          <div>
            <div class="sb-sticky">
              <div class="sb-price big">${money(item.price)}</div>
              <div class="sb-muted">${item.available === false ? "Currently unavailable" : "Booking available"}</div>
              <div class="sb-sticky-actions">
                <button type="button" class="sb-btn-primary" data-sb-book="${esc(item.id)}" ${item.available === false ? "disabled" : ""}>Book This Service</button>
                ${wa ? `<a class="sb-btn-wa" href="${esc(wa)}" target="_blank" rel="noopener">Chat on WhatsApp</a>` : ""}
              </div>
            </div>
          </div>
        </div>`;
      panel.querySelector("[data-sb-close]")?.addEventListener("click", () => this.closeModal("sb-detail"));
      panel.querySelectorAll("[data-sb-book]").forEach((btn) => btn.addEventListener("click", () => this.openBooking(item.id)));
    }

    openBooking(itemId) {
      const item = this.services.find((s) => s.id === itemId);
      const panel = this.mountEl.querySelector("[data-sb-booking-panel]");
      if (!panel) return;
      const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const slots = this.store.timeSlots || ["09:00 AM", "11:00 AM", "02:00 PM", "04:00 PM"];
      panel.innerHTML = `
        <div class="sb-modal-head">
          <div><span class="sb-eyebrow">Booking</span><h2 class="sb-modal-title">${esc(item ? item.title : "Book an appointment")}</h2></div>
          <button type="button" class="sb-close" data-sb-booking-close>✕</button>
        </div>
        <form data-sb-booking-form class="sb-form">
          <div class="sb-form-row">
            <label class="sb-field"><span>Your Name *</span><input required data-sb-b-name /></label>
            <label class="sb-field"><span>Phone / WhatsApp *</span><input required data-sb-b-phone type="tel" /></label>
          </div>
          <div class="sb-form-row">
            <label class="sb-field"><span>Date *</span><input type="date" required data-sb-b-date value="${date}" /></label>
            <label class="sb-field"><span>Time *</span><select data-sb-b-time>${slots.map((t) => `<option>${esc(t)}</option>`).join("")}</select></label>
          </div>
          ${item?.staff ? `<label class="sb-field"><span>Preferred specialist</span><input data-sb-b-staff value="${esc(item.staff)}" /></label>` : ""}
          <label class="sb-field"><span>Notes (style, allergies, preferred products)</span><textarea data-sb-b-notes rows="2"></textarea></label>
          <div data-sb-b-feedback class="sb-feedback" hidden></div>
          <button class="sb-btn-primary" type="submit">Confirm Booking</button>
        </form>`;
      this.mountEl.querySelector("#sb-booking")?.classList.remove("hidden");
      panel.querySelector("[data-sb-booking-close]")?.addEventListener("click", () => this.closeModal("sb-booking"));
      panel.querySelector("[data-sb-booking-form]")?.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fb = panel.querySelector("[data-sb-b-feedback]");
        const result = await this.submitInquiry({
          inquiryType: "APPOINTMENT",
          itemId: item?.id,
          itemTitle: item?.title,
          customerName: panel.querySelector("[data-sb-b-name]")?.value.trim(),
          customerPhone: panel.querySelector("[data-sb-b-phone]")?.value.trim(),
          preferredDate: panel.querySelector("[data-sb-b-date]")?.value,
          preferredTime: panel.querySelector("[data-sb-b-time]")?.value,
          specialist: panel.querySelector("[data-sb-b-staff]")?.value.trim(),
          notes: panel.querySelector("[data-sb-b-notes]")?.value.trim(),
        });
        if (fb) {
          fb.hidden = false;
          fb.style.background = result.ok ? "#ecfdf5" : "#fef2f2";
          fb.style.color = result.ok ? "#065f46" : "#991b1b";
          fb.textContent = result.message;
        }
        if (result.ok) panel.querySelector("[data-sb-booking-form]")?.reset();
      });
    }

    async submitInquiry(payload) {
      if (typeof this.apiSubmitInquiry === "function") return this.apiSubmitInquiry(payload);
      return { ok: true, message: "Request recorded (preview mode). Connect your Store254 store to save live bookings." };
    }

    closeModal(id) {
      this.mountEl.querySelector(`#${id}`)?.classList.add("hidden");
    }

    bind() {
      const render = () => this.render();
      this.mountEl.querySelectorAll("[data-sb-cat]").forEach((btn) =>
        btn.addEventListener("click", () => {
          this.state.category = btn.dataset.sbCat;
          render();
          this.mountEl.querySelector(".sb-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
        })
      );
      this.mountEl.querySelector("[data-sb-search]")?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        this.state.category = this.mountEl.querySelector("[data-sb-category]")?.value || "all";
        this.state.query = this.mountEl.querySelector("[data-sb-query]")?.value || "";
        this.state.minPrice = this.mountEl.querySelector("[data-sb-min]")?.value || "";
        this.state.maxPrice = this.mountEl.querySelector("[data-sb-max]")?.value || "";
        render();
        this.mountEl.querySelector(".sb-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      this.mountEl.querySelector("[data-sb-sort]")?.addEventListener("change", (ev) => {
        this.state.sort = ev.target.value;
        render();
      });
      this.mountEl.querySelector("[data-sb-reset]")?.addEventListener("click", () => {
        this.state = { category: "all", query: "", minPrice: "", maxPrice: "", sort: "featured", activeId: null, pastHero: false };
        render();
      });
      this.mountEl.querySelectorAll("[data-sb-open]").forEach((el) =>
        el.addEventListener("click", () => this.openItem(el.dataset.sbOpen))
      );
      this.mountEl.querySelectorAll("[data-sb-book]").forEach((btn) =>
        btn.addEventListener("click", () => this.openBooking(btn.dataset.sbBook))
      );
      this.mountEl.querySelectorAll("[data-sb-color]").forEach((btn) =>
        btn.addEventListener("click", () => {
          this.store.theme.primary = btn.dataset.sbColor;
          if (this.onColorChange) this.onColorChange(btn.dataset.sbColor);
          render();
        })
      );
      this.mountEl.querySelector("[data-sb-lead]")?.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const form = ev.target;
        const fb = form.querySelector("[data-sb-feedback]");
        const result = await this.submitInquiry({
          inquiryType: "APPOINTMENT",
          customerName: form.querySelector("[data-sb-name]")?.value.trim(),
          customerPhone: form.querySelector("[data-sb-phone]")?.value.trim(),
          service: form.querySelector("[data-sb-service]")?.value.trim(),
          preferredDate: form.querySelector("[data-sb-date]")?.value,
          notes: form.querySelector("[data-sb-need]")?.value.trim(),
        });
        if (fb) {
          fb.hidden = false;
          fb.style.background = result.ok ? "#ecfdf5" : "#fef2f2";
          fb.style.color = result.ok ? "#065f46" : "#991b1b";
          fb.textContent = result.message;
        }
        if (result.ok) form.reset();
      });
      this.mountEl.querySelector("#sb-detail")?.addEventListener("click", (ev) => {
        if (ev.target === ev.currentTarget) this.closeModal("sb-detail");
      });
      this.mountEl.querySelector("#sb-booking")?.addEventListener("click", (ev) => {
        if (ev.target === ev.currentTarget) this.closeModal("sb-booking");
      });
      const sync = () => {
        const hero = this.mountEl.querySelector("#sb-top");
        const header = this.mountEl.querySelector(".sb-header");
        if (!hero || !header) return;
        const past = hero.getBoundingClientRect().bottom <= header.offsetHeight + 16;
        this.state.pastHero = past;
        header.classList.toggle("is-past-hero", past);
      };
      if (typeof window !== "undefined") {
        window.addEventListener("scroll", sync, { passive: true });
        window.addEventListener("resize", sync);
      }
      sync();
    }
  }

  global.Store254SalonApp = Store254SalonApp;
})(typeof window !== "undefined" ? window : globalThis);