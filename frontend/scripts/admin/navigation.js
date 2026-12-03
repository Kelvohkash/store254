// PAGE NAVIGATION & SIDEBAR
// ═══════════════════════════════════════

function toggleAdminSidebar(forceOpen) {
  const sidebar = document.getElementById('mobile-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (!sidebar || !backdrop) return;

  const shouldOpen = typeof forceOpen === 'boolean'
    ? forceOpen
    : !sidebar.classList.contains('is-open');
  sidebar.classList.toggle('is-open', shouldOpen);
  backdrop.classList.toggle('is-visible', shouldOpen);
}

let mobilePageReturnTo = 'dashboard';

function isPropertyAdminWorkspace() {
  const ws = document.documentElement.getAttribute('data-admin-workspace');
  return ws === 'real-estate' || ws === 'rentals';
}

function canAccessAdminPage(name) {
  if ((name === 'settings' || name === 'payments') && isPropertyAdminWorkspace()) return false;
  if (typeof hasAdminPermission !== 'function') return true;
  if (name === 'dashboard' || name === 'settings') return true;
  if (name === 'products') return hasAdminPermission('manage_products');
  if (name === 'categories') return hasAdminPermission('manage_categories') || hasAdminPermission('manage_products');
  if (name === 'orders') return hasAdminPermission('manage_orders');
  if (name === 'payments') return hasAdminPermission('manage_payments');
  return true;
}

function showPage(name) {
  if ((name === 'settings' || name === 'payments') && isPropertyAdminWorkspace()) {
    name = 'dashboard';
  }
  if (!canAccessAdminPage(name)) {
    if (typeof showToast === 'function') showToast('Your account does not have permission to open that section.', false);
    return;
  }
  if ((name === 'settings' || name === 'payments') && currentPage !== 'settings' && currentPage !== 'payments') {
    mobilePageReturnTo = currentPage || 'dashboard';
  }
  toggleAdminSidebar(false);
  toggleMobileAdminMenu(false);
  ['dashboard', 'products', 'categories', 'orders', 'settings', 'payments'].forEach(p => {
    const el = document.getElementById(`page-${p}`);
    if (el) el.classList.toggle('hidden', p !== name);
    const nav = document.getElementById(`nav-${p}`);
    if (nav) nav.classList.toggle('active', p === name);
  });
  const workspaceAttr = document.documentElement.getAttribute('data-admin-workspace');
  const isRentalsWorkspace =
    workspaceAttr === 'rentals' && Boolean(window.Store254RentalsAdmin);
  const isReWorkspace =
    workspaceAttr === 'real-estate' && Boolean(window.Store254RealEstateAdmin);
  const activeWorkspaceModule = isRentalsWorkspace
    ? window.Store254RentalsAdmin
    : isReWorkspace
      ? window.Store254RealEstateAdmin
      : null;
  const reText = activeWorkspaceModule ? activeWorkspaceModule.PAGE_TEXT : null;

  const titles = {
    dashboard: reText?.dashboard?.title || 'Dashboard',
    products: reText?.products?.title || 'Products',
    categories: reText?.categories?.title || 'Categories',
    orders: reText?.orders?.title || 'Orders',
    settings: reText?.settings?.title || 'Store Settings',
    payments: reText?.payments?.title || 'M-Pesa & Payments',
  };
  const subs = {
    dashboard: reText?.dashboard?.subtitle || 'Overview of your store activity',
    products: reText?.products?.subtitle || 'Manage your product catalog',
    categories: reText?.categories?.subtitle || 'Organise products into categories',
    orders: reText?.orders?.subtitle || 'View and manage customer orders',
    settings: reText?.settings?.subtitle || 'Update your store profile and design',
    payments: reText?.payments?.subtitle || 'Configure M-Pesa payment credentials',
  };
  const titleEl = document.getElementById('page-title');
  if (titleEl) titleEl.textContent = titles[name] || name;
  const subEl = document.getElementById('page-subtitle');
  if (subEl) subEl.textContent = subs[name] || '';
  const mobileInd = document.getElementById('mobile-page-indicator');
  if (mobileInd) mobileInd.textContent = titles[name] || name;
  currentPage = name;
  document.body.classList.toggle('admin-page-open', name === 'settings' || name === 'payments');
  ['dashboard', 'products', 'categories', 'orders'].forEach((page) => {
    document.getElementById(`mobile-nav-${page}`)?.classList.toggle('active', page === name);
  });
  document.getElementById('mobile-nav-more')?.classList.toggle('active', name === 'settings' || name === 'payments');
  
  const headerAddBtn = document.getElementById('header-add-product');
  if (headerAddBtn) {
    const canManageProducts = typeof hasAdminPermission !== 'function' || hasAdminPermission('manage_products');
    const canManageCategories = typeof hasAdminPermission !== 'function' || hasAdminPermission('manage_categories') || canManageProducts;
    if (name === 'categories' && canManageCategories) {
      headerAddBtn.innerHTML = '<i data-lucide="plus" class="w-4 h-4"></i><span>Category</span>';
      headerAddBtn.onclick = () => { if (typeof openAddCategoryModal === 'function') openAddCategoryModal(); };
      headerAddBtn.classList.remove('hidden');
    } else if (name === 'settings' || name === 'payments' || !canManageProducts) {
      headerAddBtn.classList.add('hidden');
    } else {
      const addLabel = isRentalsWorkspace
        ? 'Add Rental Unit'
        : isReWorkspace
          ? 'Add Property / Rental'
          : 'Add Product';
      headerAddBtn.innerHTML = `<i data-lucide="plus" class="w-4 h-4"></i><span>${addLabel}</span>`;
      headerAddBtn.onclick = () => {
        if (isRentalsWorkspace && window.Store254RentalsAdmin?.openModal) {
          showPage('products');
          setTimeout(() => window.Store254RentalsAdmin.openModal(null), 80);
          return;
        }
        showPage('products');
        setTimeout(openAddProductModal, 100);
      };
      headerAddBtn.classList.remove('hidden');
    }
  }

  if (name === 'dashboard' && activeWorkspaceModule?.refreshDashboard) {
    activeWorkspaceModule.refreshDashboard();
  }
  if (name === 'products' && typeof loadProducts === 'function') loadProducts();
  if (name === 'categories' && typeof loadCategories === 'function') loadCategories();
  if (name === 'orders') {
    if (isRentalsWorkspace) {
      window.Store254RentalsAdmin.refreshDashboard();
    } else if (isReWorkspace) {
      window.Store254RealEstateAdmin.refreshDashboard();
    } else if (typeof loadOrders === 'function') {
      loadOrders();
    }
  }
  if (name === 'settings') {
    if (typeof loadSettings === 'function' && (typeof hasAdminPermission !== 'function' || hasAdminPermission('manage_settings'))) {
      loadSettings();
    }
    if (typeof window.refreshAdminLocationMap === 'function') {
      window.refreshAdminLocationMap();
    }
    if (typeof loadStaffAccounts === 'function' && currentAdminUser?.role === 'OWNER') {
      loadStaffAccounts();
    }
  }
  if (name === 'payments' && typeof loadPaymentSettings === 'function') loadPaymentSettings();
  if (window.lucide?.createIcons) lucide.createIcons();
}

function closeMobileAdminPage() {
  showPage(mobilePageReturnTo || 'dashboard');
}

function toggleMobileAdminMenu(forceOpen) {
  const menu = document.getElementById('mobile-admin-menu');
  if (!menu) return;
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : menu.classList.contains('hidden');
  menu.classList.toggle('hidden', !shouldOpen);
  document.body.classList.toggle('admin-menu-open', shouldOpen);
  if (shouldOpen && window.lucide?.createIcons) lucide.createIcons();
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    ['product-modal', 'category-modal', 'attribute-modal', 'order-drawer'].forEach(id => {
      document.getElementById(id)?.classList.add('hidden');
    });
    toggleMobileAdminMenu(false);
  }
});
