(function () {
  "use strict";

  const STORAGE_KEY = "store254_salon_services_v1";
  const SETTINGS_KEY = "store254_salon_settings_v1";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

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
    return num > 0 ? `KES ${num.toLocaleString("en-KE")}` : "Price on Request";
  }

  function loadServices() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch {
      /* fall through to demo data */
    }
    const demo = (window.Store254SalonData && window.Store254SalonData.DEMO_SALON_SERVICES) || [];
    return demo.map((s) => ({ ...s }));
  }

  function saveServices(items) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }

  function loadSettings() {
    try {
      return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveSettings(settings) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }

  function categoryOptions() {
    const data = window.Store254SalonData;
    if (data && Array.isArray(data.SERVICE_CATEGORIES)) {
      return data.SERVICE_CATEGORIES.map((c) => `<option value="${esc(c.value)}">${esc(c.label)}</option>`).join("");
    }
    return ["<option value='kinyozi-barber'>Kinyozi &amp; Barber</option>"].join("");
  }

  function renderServices() {
    const list = $("#admin-service-list");
    if (!list) return;
    const items = loadServices();
    if (!items.length) {
      list.innerHTML = '<div class="sb-admin-empty">No services yet. Add your first service.</div>';
      return;
    }
    list.innerHTML = items
      .map(
        (item) => `
        <div class="sb-admin-row" data-service-id="${esc(item.id)}">
          <div class="sb-admin-row-media">
            ${item.media?.images?.[0] ? `<img src="${esc(item.media.images[0])}" alt="" />` : `<span>${esc((item.title || "S").slice(0, 1).toUpperCase())}</span>`}
          </div>
          <div class="sb-admin-row-main">
            <strong>${esc(item.title)}</strong>
            <span>${esc(item.categoryLabel || "")} • ${Number(item.durationMin || 45)} mins • ${money(item.price)}</span>
          </div>
          <div class="sb-admin-row-meta">
            ${item.available === false ? '<span class="sb-admin-badge off">Unavailable</span>' : '<span class="sb-admin-badge">Available</span>'}
            ${item.badge ? `<span class="sb-admin-badge">${esc(item.badge)}</span>` : ""}
          </div>
          <div class="sb-admin-row-actions">
            <button type="button" class="sb-admin-btn tiny" data-edit="${esc(item.id)}">Edit</button>
            <button type="button" class="sb-admin-btn tiny danger" data-delete="${esc(item.id)}">Delete</button>
          </div>
        </div>`
      ).join("");
  }

  function openEditor(item) {
    const mode = item ? "edit" : "add";
    $("#admin-editor-title").textContent = mode === "edit" ? "Edit Service" : "Add Service";
    $("#admin-editor-id").value = item ? item.id : "";
    $("#f-title").value = item ? item.title : "";
    $("#f-category").innerHTML = categoryOptions();
    $("#f-category").value = item ? item.category : "kinyozi-barber";
    $("#f-price").value = item ? item.price : "";
    $("#f-duration").value = item ? item.durationMin || 45 : 45;
    $("#f-staff").value = item ? item.staff || "" : "";
    $("#f-badge").value = item ? item.badge || "" : "";
    $("#f-description").value = item ? item.description || "" : "";
    $("#f-image").value = item && item.media?.images?.[0] ? item.media.images[0] : "";
    $("#f-available").checked = item ? item.available !== false : true;
    $("#admin-editor").classList.remove("hidden");
    $("#f-title").focus();
  }

  function closeEditor() {
    $("#admin-editor").classList.add("hidden");
  }

  function collectForm() {
    const id = $("#admin-editor-id").value;
    const category = $("#f-category").value;
    const label = (window.Store254SalonData && window.Store254SalonData.getCategoryLabel
      ? window.Store254SalonData.getCategoryLabel(category)
      : category) || category;
    const image = $("#f-image").value.trim();
    return {
      id: id || `svc-${Date.now()}`,
      title: $("#f-title").value.trim(),
      category,
      categoryLabel: label,
      price: Number($("#f-price").value) || 0,
      durationMin: Number($("#f-duration").value) || 45,
      staff: $("#f-staff").value.trim(),
      badge: $("#f-badge").value.trim(),
      description: $("#f-description").value.trim(),
      available: $("#f-available").checked,
      media: { images: image ? [image] : [] },
      createdAt: new Date().toISOString(),
    };
  }

  document.addEventListener("DOMContentLoaded", () => {
    renderServices();

    $$("[data-admin-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const view = btn.dataset.adminView;
        $$("[data-admin-view]").forEach((b) => b.classList.toggle("is-active", b === btn));
        $$(".sb-admin-view").forEach((sec) => sec.classList.toggle("hidden", sec.id !== `admin-view-${view}`));
        const titles = {
          services: ["Services", "Manage what your customers see and book."],
          bookings: ["Booking Requests", "Submitted appointments appear once your store is connected."],
          settings: ["Settings", "Update your store name and contact details."],
        };
        $("#admin-view-title").textContent = titles[view][0];
        $("#admin-view-sub").textContent = titles[view][1];
      });
    });

    $("#admin-add").addEventListener("click", () => openEditor(null));
    $("#admin-editor-close").addEventListener("click", closeEditor);
    $("#admin-editor-cancel").addEventListener("click", closeEditor);
    $("#admin-editor").addEventListener("click", (ev) => {
      if (ev.target === $("#admin-editor")) closeEditor();
    });

    $("#admin-service-list").addEventListener("click", (ev) => {
      const edit = ev.target.closest("[data-edit]");
      const del = ev.target.closest("[data-delete]");
      if (edit) {
        const items = loadServices();
        openEditor(items.find((s) => s.id === edit.dataset.edit) || null);
      }
      if (del) {
        const items = loadServices().filter((s) => s.id !== del.dataset.delete);
        saveServices(items);
        renderServices();
      }
    });

    $("#admin-editor-form").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const items = loadServices();
      const payload = collectForm();
      const idx = items.findIndex((s) => s.id === payload.id);
      if (idx >= 0) items[idx] = { ...items[idx], ...payload };
      else items.unshift(payload);
      saveServices(items);
      renderServices();
      closeEditor();
    });

    $("#admin-export").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(loadServices(), null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "salon-services.json";
      a.click();
      URL.revokeObjectURL(url);
    });

    const settings = loadSettings();
    $("#settings-name").value = settings.name || window.Store254SalonData?.DEMO_STORE_CONFIG?.name || "";
    $("#settings-color").value = settings.themePrimary || "#8b3fa5";
    $("#settings-wa").value = settings.whatsapp || "";
    $("#settings-phone").value = settings.phone || "";
    $("#settings-save").addEventListener("click", () => {
      saveSettings({
        name: $("#settings-name").value.trim(),
        themePrimary: $("#settings-color").value,
        whatsapp: $("#settings-wa").value.trim(),
        phone: $("#settings-phone").value.trim(),
      });
      alert("Settings saved in this browser.");
    });
  });
})();