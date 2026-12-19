(() => {
  const listEl = document.getElementById("comparison-admin-list");
  const form = document.getElementById("comparison-product-form");
  const offersEl = document.getElementById("comparison-offers-editor");
  if (!listEl || !form || !offersEl) return;

  let products = [];
  const errorEl = document.getElementById("comparison-form-error");
  const input = (id) => document.getElementById(id);
  const safeImage = (value) => {
    try {
      const url = new URL(value);
      return ["https:", "http:"].includes(url.protocol) ? url.href : "";
    } catch { return ""; }
  };

  function addOffer(offer = {}) {
    const row = document.createElement("div");
    row.className = "comparison-offer-row";
    row.innerHTML = `
      <div class="offer-row-heading"><span>Seller offer</span><button type="button" class="comparison-remove-offer modal-btn secondary">Remove</button></div>
      <label><span>Shop or website name</span><input data-offer="sellerName" maxlength="120" value="${escapeHtml(offer.sellerName || "")}" placeholder="e.g. Example Electronics"></label>
      <label><span>Price (KES)</span><input data-offer="price" type="number" min="1" step="1" inputmode="numeric" value="${offer.price ? escapeHtml(offer.price) : ""}" placeholder="Price at this seller"></label>
      <label><span>Available from</span><select data-offer="offerType"><option value="ONLINE" ${offer.offerType === "ONLINE" ? "selected" : ""}>Online</option><option value="PHYSICAL" ${offer.offerType === "PHYSICAL" ? "selected" : ""}>Physical shop</option><option value="BOTH" ${offer.offerType === "BOTH" ? "selected" : ""}>Online and physical</option></select></label>
      <label class="offer-full"><span>Product page URL</span><input data-offer="productUrl" type="url" maxlength="2048" value="${escapeHtml(offer.productUrl || "")}" placeholder="https://shop.example/product"></label>
      <label class="offer-full"><span>Shop address</span><input data-offer="address" maxlength="240" value="${escapeHtml(offer.address || "")}" placeholder="Town, shopping centre or street"></label>
      <label class="offer-full"><span>Shop phone (optional)</span><input data-offer="contactPhone" maxlength="32" value="${escapeHtml(offer.contactPhone || "")}" placeholder="0712 345 678"></label>`;
    offersEl.append(row);
  }

  function offerData() {
    return [...offersEl.querySelectorAll(".comparison-offer-row")].map((row) => {
      const get = (key) => row.querySelector(`[data-offer="${key}"]`)?.value?.trim() || "";
      return {
        sellerName: get("sellerName"),
        price: Number(get("price")),
        offerType: get("offerType"),
        productUrl: get("productUrl") || null,
        address: get("address") || null,
        contactPhone: get("contactPhone") || null,
      };
    }).filter((offer) => offer.sellerName || offer.price || offer.productUrl || offer.address || offer.contactPhone);
  }

  function resetForm() {
    form.reset();
    input("comparison-id").value = "";
    input("comparison-status").value = "DRAFT";
    input("comparison-featured").checked = false;
    input("comparison-editor-title").textContent = "Create a product card";
    input("comparison-save-button").textContent = "Save product";
    offersEl.replaceChildren();
    addOffer();
    errorEl.hidden = true;
  }

  function renderProducts() {
    input("comparison-count").textContent = `${products.length} product${products.length === 1 ? "" : "s"}`;
    if (!products.length) {
      listEl.innerHTML = '<p class="table-message">No comparison products yet. Add a product to start the showcase.</p>';
      return;
    }
    listEl.innerHTML = products.map((product) => {
      const image = safeImage(product.imageUrl);
      const statusLabel = product.status === "PUBLISHED" ? "Published" : product.status === "ARCHIVED" ? "Archived" : "Draft";
      return `<article class="comparison-admin-item">
        ${image ? `<img class="comparison-admin-thumb" src="${escapeHtml(image)}" alt="" loading="lazy">` : '<div class="comparison-admin-thumb" aria-hidden="true"></div>'}
        <div><h4>${escapeHtml(product.title)}</h4><p>${product.offers?.length || 0} seller offer${product.offers?.length === 1 ? "" : "s"}${product.marketPrice ? ` · Market ${money(product.marketPrice)}` : ""}</p><div class="comparison-admin-badges"><span class="${product.status === "PUBLISHED" ? "is-published" : ""}">${statusLabel}</span>${product.isFeatured ? "<span>Featured</span>" : ""}</div></div>
        <div class="comparison-admin-actions"><button type="button" data-comparison-edit="${escapeHtml(product.id)}">Edit</button><button type="button" data-comparison-delete="${escapeHtml(product.id)}">Delete</button></div>
      </article>`;
    }).join("");
  }

  async function loadComparisonAdmin() {
    listEl.innerHTML = '<p class="table-message">Loading comparison products…</p>';
    const result = await platformApiFetch("/comparisons");
    if (!result.ok || !Array.isArray(result.data.data)) throw new Error(result.data.error?.message || "Could not load comparison products.");
    products = result.data.data;
    renderProducts();
  }

  function editProduct(product) {
    input("comparison-id").value = product.id;
    input("comparison-name").value = product.title || "";
    input("comparison-description").value = product.description || "";
    input("comparison-image").value = product.imageUrl || "";
    input("comparison-market-price").value = product.marketPrice || "";
    input("comparison-status").value = product.status || "DRAFT";
    input("comparison-featured").checked = Boolean(product.isFeatured);
    input("comparison-editor-title").textContent = `Edit ${product.title}`;
    input("comparison-save-button").textContent = "Save changes";
    offersEl.replaceChildren();
    (product.offers || []).forEach((offer) => addOffer(offer));
    if (!product.offers?.length) addOffer();
    errorEl.hidden = true;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorEl.hidden = true;
    const id = input("comparison-id").value;
    const priceValue = input("comparison-market-price").value;
    const payload = {
      title: input("comparison-name").value.trim(),
      description: input("comparison-description").value.trim(),
      imageUrl: input("comparison-image").value.trim() || null,
      marketPrice: priceValue ? Number(priceValue) : null,
      status: input("comparison-status").value,
      isFeatured: input("comparison-featured").checked,
      offers: offerData(),
    };
    const button = input("comparison-save-button");
    button.disabled = true;
    try {
      const result = await platformApiFetch(id ? `/comparisons/${encodeURIComponent(id)}` : "/comparisons", {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      if (!result.ok || !result.data.success) throw new Error(result.data.error?.message || "Could not save this product.");
      await loadComparisonAdmin();
      resetForm();
      showAdminToast(id ? "Comparison product updated." : "Comparison product created.");
    } catch (error) {
      errorEl.textContent = error.message || "Could not save this product.";
      errorEl.hidden = false;
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById("comparison-add-offer")?.addEventListener("click", () => addOffer());
  document.getElementById("comparison-reset-button")?.addEventListener("click", resetForm);
  document.getElementById("comparison-new-button")?.addEventListener("click", () => {
    resetForm();
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  offersEl.addEventListener("click", (event) => {
    const remove = event.target.closest(".comparison-remove-offer");
    if (remove) remove.closest(".comparison-offer-row")?.remove();
  });
  listEl.addEventListener("click", async (event) => {
    const edit = event.target.closest("[data-comparison-edit]");
    if (edit) {
      const product = products.find((item) => item.id === edit.dataset.comparisonEdit);
      if (product) editProduct(product);
      return;
    }
    const remove = event.target.closest("[data-comparison-delete]");
    if (!remove) return;
    const product = products.find((item) => item.id === remove.dataset.comparisonDelete);
    if (!product || !await confirmDialog("Delete comparison product?", `Delete “${product.title}” and all its seller offers?`, true)) return;
    remove.disabled = true;
    const result = await platformApiFetch(`/comparisons/${encodeURIComponent(product.id)}`, { method: "DELETE" });
    if (!result.ok || !result.data.success) {
      showAdminToast(result.data.error?.message || "Could not delete this product.", true);
      remove.disabled = false;
      return;
    }
    if (input("comparison-id").value === product.id) resetForm();
    await loadComparisonAdmin();
    showAdminToast("Comparison product deleted.");
  });

  window.loadComparisonAdmin = loadComparisonAdmin;
  resetForm();
})();
