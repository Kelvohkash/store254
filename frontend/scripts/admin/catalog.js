// PRODUCTS
// ═══════════════════════════════════════

let productAttributeDraft = {};
let productAttributeLoadToken = 0;

function captureProductAttributeFields() {
  document.querySelectorAll('[data-product-attribute-code]').forEach((field) => {
    const code = field.dataset.productAttributeCode;
    const value = field.value.trim();
    if (!value) {
      delete productAttributeDraft[code];
    } else if (field.dataset.productAttributeType === 'NUMBER' && Number.isFinite(Number(value))) {
      productAttributeDraft[code] = Number(value);
    } else {
      productAttributeDraft[code] = value;
    }
  });
}

function collectProductAttributeFields() {
  captureProductAttributeFields();
  return { ...productAttributeDraft };
}

async function loadProductAttributeFields(categoryId, initialAttributes = null) {
  const section = document.getElementById('product-attributes-section');
  const container = document.getElementById('product-attributes-fields');
  if (!section || !container) return;

  if (initialAttributes) productAttributeDraft = { ...initialAttributes };
  else captureProductAttributeFields();

  const token = ++productAttributeLoadToken;
  container.innerHTML = '<p class="text-xs text-slate-500">Loading product details…</p>';
  section.classList.remove('hidden');

  // Load definitions once, then keep globals and only the selected category's
  // ancestor chain. This inherits useful parent fields without sibling fields.
  const response = await apiFetch('/attributes');
  if (token !== productAttributeLoadToken) return;
  if (!response.ok) {
    section.classList.add('hidden');
    container.innerHTML = '';
    return;
  }

  const definitions = Array.isArray(response.data?.data) ? response.data.data : [];
  const relevantCategoryIds = new Set();
  let ancestor = (flatCategories || []).find((category) => category.id === categoryId);
  while (ancestor && !relevantCategoryIds.has(ancestor.id)) {
    relevantCategoryIds.add(ancestor.id);
    ancestor = (flatCategories || []).find((category) => category.id === ancestor.parentId);
  }
  const applicable = definitions.filter((definition) =>
    !definition.categoryId || relevantCategoryIds.has(definition.categoryId)
  );

  if (!applicable.length) {
    section.classList.add('hidden');
    container.innerHTML = '';
    return;
  }

  container.innerHTML = applicable.map((definition) => {
    const code = String(definition.code || '');
    const name = String(definition.name || code);
    const value = productAttributeDraft[code] ?? '';
    const required = definition.isRequired ? 'required' : '';
    const type = definition.type || 'TEXT';
    const options = Array.isArray(definition.options) ? definition.options : [];
    const id = `product-attribute-${code}`;
    let control;

    if (type === 'BOOLEAN') {
      control = `<select id="${escHtml(id)}" data-product-attribute-code="${escHtml(code)}" data-product-attribute-type="BOOLEAN" class="input" ${required}>
        <option value="">Choose…</option><option value="true" ${String(value) === 'true' ? 'selected' : ''}>Yes</option><option value="false" ${String(value) === 'false' ? 'selected' : ''}>No</option>
      </select>`;
    } else if (type === 'SELECT') {
      control = `<input id="${escHtml(id)}" data-product-attribute-code="${escHtml(code)}" data-product-attribute-type="TEXT" type="text" list="${escHtml(id)}-options" value="${escHtml(value)}" class="input" ${required}>
        <datalist id="${escHtml(id)}-options">${options.map((option) => `<option value="${escHtml(option)}"></option>`).join('')}</datalist>`;
    } else {
      const isNumber = type === 'NUMBER' || type === 'RANGE';
      control = `<input id="${escHtml(id)}" data-product-attribute-code="${escHtml(code)}" data-product-attribute-type="${isNumber ? type : 'TEXT'}" type="${isNumber ? 'number' : 'text'}" value="${escHtml(value)}" class="input" ${required}>`;
    }

    return `<label class="block text-xs font-bold text-slate-700" for="${escHtml(id)}">${escHtml(name)}${definition.isRequired ? ' *' : ''}${control}</label>`;
  }).join('');
}

let productsCurrentPage = 1;
const productsPerPage = 10;
let currentFilteredProducts = [];
let activeProductStatusFilter = '';

function formatProductStatus(status) {
  const labels = {
    PUBLISHED: 'Published',
    DRAFT: 'Draft',
    ARCHIVED: 'Archived',
  };
  return labels[status] || status || 'Draft';
}

function formatMobileStockLabel(product) {
  if (product.itemType === 'SERVICE') {
    const paused = product.metadata?.serviceConfig?.available === false;
    return paused ? 'Bookings paused' : 'Bookable service';
  }
  if (product.itemType === 'DIGITAL') return 'Digital download';
  if (!product.trackInventory) return 'Available';
  const qty = Number(product.stockQuantity || 0);
  if (qty <= 0) return 'Out of stock';
  if (qty < 5) return `${qty} left`;
  return `${qty} in stock`;
}

function updateProductCountBadge(filteredCount) {
  const badge = document.getElementById('products-count-badge');
  if (!badge) return;
  const total = allProducts.length;
  if (!total) {
    badge.textContent = '';
    return;
  }
  badge.textContent = filteredCount === total
    ? `${total} item${total === 1 ? '' : 's'}`
    : `${filteredCount} of ${total}`;
}

async function loadProducts() {
  const r = await apiFetch('/items?limit=200&includeAll=true');
  const rawItems = r.ok ? (r.data?.data?.items || r.data?.data || []) : [];
  allProducts = Array.isArray(rawItems) ? rawItems : [];
  productsCurrentPage = 1;
  filterProducts();

  // Also load categories for the dropdown
  if (typeof loadCategoriesForDropdown === 'function') {
    await loadCategoriesForDropdown();
  }
}

function filterProductsByStatus(status) {
  activeProductStatusFilter = status || '';
  ['', 'PUBLISHED', 'DRAFT', 'LOW_STOCK', 'ARCHIVED'].forEach((key) => {
    const btn = document.getElementById(`product-filter-${key || 'ALL'}`);
    if (btn) btn.className = `text-xs ${activeProductStatusFilter === key ? 'btn-primary' : 'btn-secondary'}`;
  });
  filterProducts();
}
window.filterProductsByStatus = filterProductsByStatus;

function filterProducts() {
  const q = (document.getElementById('product-search')?.value || '').toLowerCase().trim();
  productsCurrentPage = 1;
  currentFilteredProducts = allProducts.filter((p) => {
    const matchesSearch = !q || (p.title || '').toLowerCase().includes(q) || (p.categoryName || '').toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (!activeProductStatusFilter) return true;
    if (activeProductStatusFilter === 'LOW_STOCK') {
      return p.itemType === 'PHYSICAL' && Boolean(p.trackInventory) && Number(p.stockQuantity || 0) < 5;
    }
    return p.status === activeProductStatusFilter;
  });
  renderProductsTable(currentFilteredProducts);
}

function renderProductsTable(products) {
  currentFilteredProducts = products || [];
  const adminWorkspace = document.documentElement.getAttribute('data-admin-workspace');
  if (
    adminWorkspace === 'rentals' &&
    window.Store254RentalsAdmin?.renderRentalsTableOverride?.(currentFilteredProducts)
  ) {
    return;
  }
  if (
    adminWorkspace === 'real-estate' &&
    window.Store254RealEstateAdmin?.renderPropertiesTableOverride?.(currentFilteredProducts)
  ) {
    return;
  }
  updateProductCountBadge(currentFilteredProducts.length);
  const tbody = document.getElementById('products-table-body');
  if (!tbody) return;
  if (products.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="px-5 py-10 text-center text-slate-400">No products found.</td></tr>';
    renderPaginationControls({
      containerId: 'products-pagination',
      currentPage: 1,
      totalPages: 0,
      totalItems: 0,
      itemsPerPage: productsPerPage,
      onPageChange: 'setProductsPage'
    });
    return;
  }

  const totalPages = Math.ceil(products.length / productsPerPage);
  if (productsCurrentPage > totalPages) productsCurrentPage = totalPages;
  if (productsCurrentPage < 1) productsCurrentPage = 1;

  const startIdx = (productsCurrentPage - 1) * productsPerPage;
  const pageProducts = products.slice(startIdx, startIdx + productsPerPage);

  tbody.innerHTML = pageProducts.map(p => {
    const isService = p.itemType === 'SERVICE';
    const isDigital = p.itemType === 'DIGITAL';
    const servicePaused = isService && p.metadata?.serviceConfig?.available === false;
    const stockTone = isService
      ? (servicePaused ? 'is-low' : 'is-ok')
      : !p.trackInventory
        ? 'is-ok'
        : p.stockQuantity <= 0
          ? 'is-out'
          : p.stockQuantity < 5
            ? 'is-low'
            : 'is-ok';
    const desktopStockText = isService
      ? (servicePaused ? 'Paused' : 'Bookable')
      : isDigital
        ? 'Digital'
        : p.trackInventory
          ? p.stockQuantity
          : '∞';
    const desktopStockClass = isService
      ? (servicePaused ? 'text-amber-600 font-semibold' : 'text-indigo-700 font-semibold')
      : isDigital
        ? 'text-cyan-700 font-semibold'
        : p.stockQuantity <= 0
          ? 'text-red-600'
          : p.stockQuantity < 5
            ? 'text-amber-600'
            : 'text-slate-700';
    const statusClass = p.status === 'PUBLISHED'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : p.status === 'DRAFT'
        ? 'bg-slate-50 text-slate-600 border-slate-200'
        : 'bg-red-50 text-red-600 border-red-200';
    const storeCtx = typeof getAdminStoreInfo === 'function' ? getAdminStoreInfo() : null;
    const thumbSvg = window.Store254ItemArtwork
      ? window.Store254ItemArtwork.renderSvgString(p, { businessType: storeCtx?.businessType, storeName: storeCtx?.name, categoryName: p.categoryName })
      : '<i data-lucide="image" class="w-4 h-4 text-slate-400"></i>';
    const typePill = isService
      ? '<span class="ml-1.5 inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">Service</span>'
      : isDigital
        ? '<span class="ml-1.5 inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-700 border border-cyan-200">Digital</span>'
        : '';
    return `
    <tr class="admin-product-row hover:bg-slate-50 transition-colors cursor-pointer" onclick="openEditProductModal(${inlineJs(p.id)})">
      <td data-label="Product" class="px-5 py-3">
        <div class="admin-product-identity flex items-center gap-3">
          ${p.images?.[0]
            ? `<img src="${escHtml(p.images[0])}" class="admin-product-thumb w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0" onerror="this.classList.add('hidden'); this.nextElementSibling.classList.remove('hidden')"><div class="admin-product-thumb-fallback hidden w-9 h-9 rounded-lg overflow-hidden border border-slate-200 shrink-0">${thumbSvg}</div>`
            : `<div class="admin-product-thumb-fallback w-9 h-9 rounded-lg overflow-hidden border border-slate-200 shrink-0">${thumbSvg}</div>`}
          <div class="min-w-0">
            <p class="admin-product-title font-normal text-slate-900 text-sm">${escHtml(p.title)}${typePill}</p>
          </div>
        </div>
      </td>
      <td data-label="Category" class="px-5 py-3 text-xs text-slate-500 ${p.categoryName ? '' : 'admin-product-cat-empty'}">
        <span class="admin-product-cat-pill">${escHtml(p.categoryName || '—')}</span>
      </td>
      <td data-label="Price" class="px-5 py-3">
        <div class="admin-product-price-wrap">
          <p class="font-normal text-slate-900 text-sm">${(p.metadata?.isPortfolioProject || Number(p.basePrice) === 0) ? '<span class="text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">Portfolio</span>' : fmt(p.basePrice)}</p>
          ${p.compareAtPrice && Number(p.basePrice) > 0 ? `<p class="text-xs text-slate-400 line-through">${fmt(p.compareAtPrice)}</p>` : ''}
        </div>
      </td>
      <td data-label="Stock" class="px-5 py-3">
        <span class="admin-stock-desktop text-sm font-normal ${desktopStockClass}">${desktopStockText}</span>
        <span class="admin-stock-mobile ${stockTone}">${escHtml(formatMobileStockLabel(p))}</span>
      </td>
      <td data-label="Status" class="px-5 py-3">
        <span class="admin-product-status-pill text-[10px] font-semibold px-2 py-0.5 rounded-full border ${statusClass}">${escHtml(formatProductStatus(p.status))}</span>
      </td>
      <td data-label="Actions" class="px-5 py-3 text-right" onclick="event.stopPropagation()">
        <div class="admin-product-actions-wrap inline-flex items-center justify-end gap-1.5">
          <button type="button" onclick="openEditProductModal(${inlineJs(p.id)})" class="admin-product-action-edit text-xs font-normal text-slate-500 hover:text-emerald-600 px-2 py-1 rounded-lg hover:bg-emerald-50 transition-all">
            <i data-lucide="pencil" class="w-3.5 h-3.5 md:hidden"></i>
            <span>Edit</span>
          </button>
          <button type="button" onclick="deleteProduct(${inlineJs(p.id)}, ${inlineJs(p.title)})" class="admin-product-action-delete text-xs font-normal text-slate-500 hover:text-red-600 px-2 py-1 rounded-lg hover:bg-red-50 transition-all" aria-label="Delete ${escHtml(p.title)}" title="Delete product">
            <i data-lucide="trash-2" class="w-3.5 h-3.5 md:hidden"></i>
            <span class="admin-action-label-desktop">Delete</span>
          </button>
        </div>
      </td>
    </tr>
  `;
  }).join('');

  renderPaginationControls({
    containerId: 'products-pagination',
    currentPage: productsCurrentPage,
    totalPages,
    totalItems: products.length,
    itemsPerPage: productsPerPage,
    onPageChange: 'setProductsPage'
  });

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

window.setProductsPage = function(page) {
  productsCurrentPage = page;
  renderProductsTable(currentFilteredProducts);
  const tableEl = document.getElementById('products-table-body');
  if (tableEl) tableEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};

function syncRealEstateItemFields(reMeta = null) {
  const section = document.getElementById('product-real-estate-section');
  if (!section) return;
  const storeInfo = typeof getAdminStoreInfo === 'function' ? getAdminStoreInfo() : (typeof tenantInfo !== 'undefined' ? tenantInfo : null);
  const isRealEstate = storeInfo?.businessType === 'REAL_ESTATE' || storeInfo?.settings?.templateId === 'real-estate';
  section.classList.toggle('hidden', !isRealEstate);
  if (!isRealEstate) return;
  const meta = reMeta || {};
  const setV = (elId, val) => {
    const el = document.getElementById(elId);
    if (el) el.value = val ?? '';
  };
  setV('re-item-tx-type', meta.transactionType || 'sale');
  setV('re-item-category', meta.category || 'house');
  setV('re-item-status', meta.status || 'available');
  setV('re-item-landmark', meta.landmarkDistance || '');
  setV('re-item-video', meta.videoUrl || '');
  setV('re-item-deposit-pct', meta.installmentPlan?.depositPercent ?? '');
  setV('re-item-months', meta.installmentPlan?.months ?? '');
  setV('re-item-rent-deposit', meta.deposit ?? '');
  setV('re-item-service-charge', meta.serviceCharge ?? '');
}

function collectRealEstateItemMetadata() {
  const section = document.getElementById('product-real-estate-section');
  if (!section || section.classList.contains('hidden')) return null;
  const txType = document.getElementById('re-item-tx-type')?.value || 'sale';
  const category = document.getElementById('re-item-category')?.value || 'house';
  const status = document.getElementById('re-item-status')?.value || 'available';
  const landmarkDistance = (document.getElementById('re-item-landmark')?.value || '').trim();
  const videoUrl = (document.getElementById('re-item-video')?.value || '').trim();
  const depPct = parseInt(document.getElementById('re-item-deposit-pct')?.value || '', 10);
  const months = parseInt(document.getElementById('re-item-months')?.value || '', 10);
  const rentDep = parseInt(document.getElementById('re-item-rent-deposit')?.value || '', 10);
  const serviceCharge = parseInt(document.getElementById('re-item-service-charge')?.value || '', 10);

  const out = {
    transactionType: txType,
    category,
    status,
    period: txType === 'rent' || txType === 'lease' ? 'month' : 'once',
  };
  if (landmarkDistance) out.landmarkDistance = landmarkDistance;
  if (videoUrl) out.videoUrl = videoUrl;
  if (Number.isFinite(depPct) && depPct > 0 && Number.isFinite(months) && months > 0) {
    out.installmentPlan = { depositPercent: depPct, months };
  }
  if (Number.isFinite(rentDep) && rentDep >= 0) out.deposit = rentDep;
  if (Number.isFinite(serviceCharge) && serviceCharge >= 0) out.serviceCharge = serviceCharge;
  return out;
}

function openAddProductModal() {
  productAttributeDraft = {};
  const isStorePortfolio = typeof isStorePortfolioModeEnabled === 'function'
    ? isStorePortfolioModeEnabled()
    : Boolean(tenantInfo?.settings?.portfolioMode || tenantInfo?.businessType === 'PORTFOLIO');
  document.getElementById('product-modal-title').textContent = 'Add Product';
  document.getElementById('product-id').value = '';
  document.getElementById('product-title').value = '';
  document.getElementById('product-description').value = '';
  document.getElementById('product-price').value = isStorePortfolio ? '0' : '';
  document.getElementById('product-compare-price').value = '';
  document.getElementById('product-stock').value = '0';
  const portfolioCheckEl = document.getElementById('product-portfolio-project');
  if (portfolioCheckEl) portfolioCheckEl.checked = isStorePortfolio;
  const projectUrlEl = document.getElementById('product-project-url');
  if (projectUrlEl) projectUrlEl.value = '';
  const statusSel = document.getElementById('service-booking-status');
  if (statusSel) statusSel.value = 'available';
  const modeSel = document.getElementById('service-delivery-mode');
  if (modeSel) modeSel.value = 'FLEXIBLE';
  const durInput = document.getElementById('service-duration-label');
  if (durInput) durInput.value = '';
  const artModeEl = document.getElementById('product-artwork-mode');
  if (artModeEl) artModeEl.value = 'auto';
  const artIconEl = document.getElementById('product-artwork-icon');
  if (artIconEl) artIconEl.value = '';
  const artSearchEl = document.getElementById('product-artwork-search');
  if (artSearchEl) artSearchEl.value = '';

  if (typeof setProductImages === 'function') {
    setProductImages([]);
  } else {
    const imgInput = document.getElementById('product-images');
    if (imgInput) imgInput.value = '';
    if (typeof updateProductImageCount === 'function') updateProductImageCount();
  }
  document.getElementById('product-status').value = 'PUBLISHED';
  document.getElementById('product-type').value = 'PHYSICAL';
  if (typeof syncItemEditorTypeUI === 'function') syncItemEditorTypeUI('PHYSICAL');
  if (typeof renderVariantRows === 'function') renderVariantRows([]);
  document.getElementById('product-category').value = '';
  loadProductAttributeFields('');
  syncRealEstateItemFields(null);
  if (
    document.documentElement.getAttribute('data-admin-workspace') === 'real-estate' &&
    window.Store254RealEstateAdmin?.syncPropertyModalUI
  ) {
    window.Store254RealEstateAdmin.syncPropertyModalUI(false);
  }
  document.getElementById('product-modal-error').classList.add('hidden');
  document.getElementById('product-modal').classList.remove('hidden');
  if (typeof handleItemArtworkPreviewInput === 'function') handleItemArtworkPreviewInput();
  lucide.createIcons();
}

async function openEditProductModal(id) {
  const p = allProducts.find(x => x.id === id);
  if (!p) return;
  document.getElementById('product-id').value = p.id;
  document.getElementById('product-title').value = p.title;
  document.getElementById('product-description').value = p.description || '';
  document.getElementById('product-price').value = p.basePrice ?? 0;
  document.getElementById('product-compare-price').value = p.compareAtPrice || '';
  document.getElementById('product-stock').value = p.stockQuantity || 0;
  const isStorePortfolio = typeof isStorePortfolioModeEnabled === 'function'
    ? isStorePortfolioModeEnabled()
    : Boolean(tenantInfo?.settings?.portfolioMode || tenantInfo?.businessType === 'PORTFOLIO');
  const portfolioCheckEl = document.getElementById('product-portfolio-project');
  if (portfolioCheckEl) {
    portfolioCheckEl.checked = Boolean(p.metadata?.isPortfolioProject || Number(p.basePrice) === 0 || isStorePortfolio);
  }
  const projectUrlEl = document.getElementById('product-project-url');
  if (projectUrlEl) projectUrlEl.value = p.metadata?.projectUrl || '';

  const serviceConfig = p.metadata?.serviceConfig || {};
  const statusSel = document.getElementById('service-booking-status');
  if (statusSel) statusSel.value = serviceConfig.available === false ? 'paused' : 'available';
  const modeSel = document.getElementById('service-delivery-mode');
  if (modeSel) modeSel.value = serviceConfig.deliveryMode || 'FLEXIBLE';
  const durInput = document.getElementById('service-duration-label');
  if (durInput) durInput.value = serviceConfig.duration || '';

  const artSearchEl = document.getElementById('product-artwork-search');
  if (artSearchEl) artSearchEl.value = '';
  const explicitArtwork = p.metadata?.artworkIcon || '';
  const artModeEl = document.getElementById('product-artwork-mode');
  if (artModeEl) artModeEl.value = explicitArtwork ? 'manual' : 'auto';

  if (typeof setProductImages === 'function') {
    setProductImages(p.images || []);
  } else {
    const imgInput = document.getElementById('product-images');
    if (imgInput) imgInput.value = (p.images || []).join('\n');
    if (typeof updateProductImageCount === 'function') updateProductImageCount();
  }
  document.getElementById('product-status').value = p.status || 'PUBLISHED';
  document.getElementById('product-type').value = p.itemType || 'PHYSICAL';
  if (typeof syncItemEditorTypeUI === 'function') syncItemEditorTypeUI(p.itemType || 'PHYSICAL');
  if (typeof renderVariantRows === 'function') renderVariantRows(p.variants || []);
  document.getElementById('product-category').value = p.categoryId || '';
  productAttributeDraft = { ...(p.attributes || {}) };
  await loadProductAttributeFields(p.categoryId || '', p.attributes || {});
  syncRealEstateItemFields(p.metadata?.realEstate || null);
  if (
    document.documentElement.getAttribute('data-admin-workspace') === 'real-estate' &&
    window.Store254RealEstateAdmin?.syncPropertyModalUI
  ) {
    window.Store254RealEstateAdmin.syncPropertyModalUI(true);
  }
  document.getElementById('product-modal-error').classList.add('hidden');
  document.getElementById('product-modal').classList.remove('hidden');
  if (explicitArtwork && typeof selectManualItemArtwork === 'function') {
    selectManualItemArtwork(explicitArtwork);
  } else if (typeof handleItemArtworkPreviewInput === 'function') {
    handleItemArtworkPreviewInput();
  }
  lucide.createIcons();
}

async function handleSaveProduct(e) {
  e.preventDefault();
  const btn = document.getElementById('product-save-btn');
  const errEl = document.getElementById('product-modal-error');
  const id = document.getElementById('product-id').value;
  const images = typeof getProductImages === 'function'
    ? getProductImages()
    : (document.getElementById('product-images')?.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean) || []);
  if (images.length > 5) {
    errEl.textContent = 'A product can have at most 5 photos. Remove extra photos before saving.';
    errEl.classList.remove('hidden');
    if (typeof updateProductImageCount === 'function') updateProductImageCount();
    return;
  }

  const itemType = document.getElementById('product-type').value || 'PHYSICAL';
  const isService = itemType === 'SERVICE';
  const isDigital = itemType === 'DIGITAL';
  const isStorePortfolio = typeof isStorePortfolioModeEnabled === 'function'
    ? isStorePortfolioModeEnabled()
    : Boolean(tenantInfo?.settings?.portfolioMode || tenantInfo?.businessType === 'PORTFOLIO');
  const isPortfolioProject = Boolean(
    document.getElementById('product-portfolio-project')?.checked || isStorePortfolio
  );
  const rawProjectUrl = (document.getElementById('product-project-url')?.value || '').trim();
  if (rawProjectUrl) {
    try {
      const parsedUrl = new URL(rawProjectUrl);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new Error('Invalid protocol');
      }
    } catch {
      errEl.textContent = 'Live Project URL must start with http:// or https://.';
      errEl.classList.remove('hidden');
      return;
    }
  }
  const parsedPrice = parseInt(document.getElementById('product-price').value, 10);
  const basePrice = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0;
  if (!isPortfolioProject && basePrice < 1) {
    errEl.textContent = 'Price must be at least KES 1 unless Portfolio / Showcase Project is enabled.';
    errEl.classList.remove('hidden');
    return;
  }

  const artworkMode = document.getElementById('product-artwork-mode')?.value || 'auto';
  const artworkIconVal = artworkMode === 'manual' ? (document.getElementById('product-artwork-icon')?.value || '') : '';
  const metadata = {};
  if (artworkIconVal) metadata.artworkIcon = artworkIconVal;
  if (isPortfolioProject) metadata.isPortfolioProject = true;
  if (rawProjectUrl) metadata.projectUrl = rawProjectUrl;
  if (isService) {
    metadata.serviceConfig = {
      available: (document.getElementById('service-booking-status')?.value || 'available') !== 'paused',
      deliveryMode: document.getElementById('service-delivery-mode')?.value || 'FLEXIBLE',
      duration: document.getElementById('service-duration-label')?.value?.trim() || '',
    };
  }
  const realEstateMeta = collectRealEstateItemMetadata();
  if (realEstateMeta) {
    metadata.realEstate = realEstateMeta;
  }

  btn.disabled = true;
  btn.innerHTML = 'Saving...';
  errEl.classList.add('hidden');

  const body = {
    title: document.getElementById('product-title').value.trim(),
    description: document.getElementById('product-description').value.trim() || undefined,
    basePrice,
    compareAtPrice: parseInt(document.getElementById('product-compare-price').value) || undefined,
    stockQuantity: isService || isDigital ? 0 : (parseInt(document.getElementById('product-stock').value) || 0),
    images,
    status: document.getElementById('product-status').value,
    itemType,
    categoryId: document.getElementById('product-category').value || undefined,
    attributes: collectProductAttributeFields(),
    metadata,
    trackInventory: !isService && !isDigital,
    variants: typeof collectProductVariants === 'function' ? collectProductVariants() : [],
  };

  const r = id
    ? await apiFetch(`/items/${id}`, { method: 'PUT', body: JSON.stringify(body) })
    : await apiFetch('/items', { method: 'POST', body: JSON.stringify(body) });

  btn.disabled = false;
  btn.innerHTML = `<i data-lucide="save" class="w-4 h-4"></i> Save ${isService ? 'Service' : 'Product'}`;
  lucide.createIcons();

  if (!r.ok) {
    errEl.textContent = apiErrorMessage(r, `Failed to save ${isService ? 'service' : 'product'}.`);
    errEl.classList.remove('hidden');
    return;
  }

  closeModal('product-modal');
  showToast(id ? `${isService ? 'Service' : 'Product'} updated!` : `${isService ? 'Service' : 'Product'} added!`);
  await loadProducts();
  if (
    document.documentElement.getAttribute('data-admin-workspace') === 'real-estate' &&
    window.Store254RealEstateAdmin?.refreshDashboard
  ) {
    await window.Store254RealEstateAdmin.refreshDashboard();
  }
}

async function deleteProduct(id, title) {
  if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;
  const r = await apiFetch(`/items/${id}`, { method: 'DELETE' });
  if (r.ok) {
    showToast('Product deleted.');
    allProducts = allProducts.filter(p => p.id !== id);
    currentFilteredProducts = currentFilteredProducts.filter(p => p.id !== id);
    const maxPage = Math.max(1, Math.ceil(currentFilteredProducts.length / productsPerPage));
    if (productsCurrentPage > maxPage) productsCurrentPage = maxPage;
    renderProductsTable(currentFilteredProducts);
  } else {
    showToast(apiErrorMessage(r, 'Failed to delete.'), false);
  }
}
