(() => {
  const file = document.getElementById("comparison-import-file");
  const button = document.getElementById("comparison-import-button");
  const status = document.getElementById("comparison-import-status");
  if (!file || !button || !status) return;
  let pending = [];

  function describe() {
    status.textContent = pending.length
      ? pending.length + " product(s) ready: " + pending.map(p => p.title).join(", ")
      : "Choose a JSON file to preview.";
    button.disabled = !pending.length;
  }

  file.addEventListener("change", async () => {
    pending = [];
    button.disabled = true;
    const selected = file.files[0];
    if (!selected) { describe(); return; }
    try {
      if (selected.size > 1024 * 1024) throw new Error("File must be under 1 MB.");
      const data = JSON.parse(await selected.text());
      const products = Array.isArray(data) ? data : Array.isArray(data.products) ? data.products : [data];
      if (!products.length || products.length > 100) throw new Error("Include between 1 and 100 products.");
      for (const product of products) {
        if (!product || typeof product.title !== "string" || product.title.trim().length < 2 ||
            typeof product.description !== "string" || !product.description.trim() ||
            !Array.isArray(product.offers) || !product.offers.length || product.offers.length > 30) {
          throw new Error("Each product needs a title, description and 1–30 offers.");
        }
        for (const offer of product.offers) {
          if (!offer || typeof offer.sellerName !== "string" || !offer.sellerName.trim() ||
              !Number.isInteger(offer.price) || offer.price < 1 ||
              !["ONLINE", "PHYSICAL", "BOTH"].includes(offer.offerType)) {
            throw new Error("Each offer needs a seller name, whole KES price and offer type.");
          }
        }
      }
      pending = products;
      describe();
    } catch (error) {
      status.textContent = error.message || "Could not read the JSON file.";
    }
  });

  button.addEventListener("click", async () => {
    if (!pending.length) return;
    button.disabled = true;
    file.disabled = true;
    let imported = 0;
    const failed = [];
    try {
      const response = await fetch("/api/platform/locations/counties");
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.counties)) throw new Error("Could not load counties.");
      for (const product of pending) {
        try {
          const offers = product.offers.map(offer => {
            const local = offer.coverage === "LOCAL" || (!offer.coverage && offer.offerType === "PHYSICAL");
            const county = local ? data.counties.find(c =>
              c.id === offer.countyId || c.name.toLowerCase() === String(offer.countyName || "").trim().toLowerCase()) : null;
            if (local && !county) throw new Error("Unknown county: " + (offer.countyName || offer.countyId || "missing"));
            return { ...offer, coverage: local ? "LOCAL" : "GLOBAL",
              countyId: county?.id || null, countyName: county?.name || null };
          });
          const { imageUrl, imageUrls, ...details } = product;
          const result = await platformApiFetch("/comparisons", {
            method: "POST",
            body: JSON.stringify({ ...details, status: "DRAFT", isFeatured: false, offers })
          });
          if (!result.ok || !result.data.success) throw new Error(result.data.error?.message || "Product was not accepted.");
          imported++;
        } catch (error) {
          failed.push({ product, message: error.message || "Import failed." });
        }
      }
      pending = failed.map(item => item.product);
      status.textContent = imported + " draft(s) imported." + (failed.length
        ? " Failed: " + failed.map(item => item.product.title + " (" + item.message + ")").join("; ")
        : " Review them in the catalog before publishing.");
      if (imported) await window.loadComparisonAdmin?.();
    } catch (error) {
      status.textContent = error.message || "Import could not start.";
    } finally {
      file.disabled = false;
      button.disabled = !pending.length;
    }
  });
})();
