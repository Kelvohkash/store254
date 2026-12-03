// CONFIG & STATE
// ═══════════════════════════════════════
const isLocalDev =
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1' ||
  window.location.hostname.endsWith('.localhost');
const API = `${isLocalDev ? 'http://localhost:8787' : ''}/api`;
const host = window.location.hostname.toLowerCase();
let tenantSlug = null;
if (host.endsWith('.store254.co.ke')) {
  const sub = host.slice(0, -'.store254.co.ke'.length);
  if (sub && sub !== 'www' && sub !== 'api') tenantSlug = sub;
} else if (host.endsWith('.localhost')) {
  const sub = host.slice(0, -'.localhost'.length);
  if (sub && sub !== 'www' && sub !== 'api') tenantSlug = sub;
} else {
  const parts = host.split('.');
  tenantSlug = (parts.length >= 3 && parts[0] !== 'store254' && parts[0] !== 'www') ? parts[0] : null;
}
const urlParams = new URLSearchParams(window.location.search);
const queryStore = urlParams.get('store') || urlParams.get('subdomain');
if (queryStore) {
  tenantSlug = queryStore.toLowerCase().trim();
}

// Remove legacy persisted owner credentials; the current token stays in memory only.
localStorage.removeItem('store254_owner_token');
let hasSession = false;
let adminAccessToken = null;
let currentAdminUser = null;
let tenantInfo = null;
let allProducts = [];
let allOrders = [];
let flatCategories = [];
let currentPage = 'dashboard';

function hasAdminPermission(permission) {
  if (!currentAdminUser) return false;
  if (['OWNER', 'ADMIN'].includes(currentAdminUser.role)) return true;
  const perms = Array.isArray(currentAdminUser.permissions) ? currentAdminUser.permissions : [];
  return perms.includes('*') || perms.includes(permission);
}

function applyRolePermissionsUI() {
  const isOwner = currentAdminUser?.role === 'OWNER';
  const toggleAllowed = (id, allowed) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', !allowed);
  };

  toggleAllowed('nav-products', hasAdminPermission('manage_products'));
  toggleAllowed('nav-categories', hasAdminPermission('manage_categories') || hasAdminPermission('manage_products'));
  toggleAllowed('nav-orders', hasAdminPermission('manage_orders'));
  toggleAllowed('nav-payments', hasAdminPermission('manage_payments'));
  toggleAllowed('mobile-nav-products', hasAdminPermission('manage_products'));
  toggleAllowed('mobile-nav-categories', hasAdminPermission('manage_categories') || hasAdminPermission('manage_products'));
  toggleAllowed('mobile-nav-orders', hasAdminPermission('manage_orders'));
  toggleAllowed('mobile-quick-products', hasAdminPermission('manage_products'));
  toggleAllowed('mobile-quick-orders', hasAdminPermission('manage_orders'));
  toggleAllowed('mobile-quick-categories', hasAdminPermission('manage_categories') || hasAdminPermission('manage_products'));
  toggleAllowed('mobile-menu-payments', hasAdminPermission('manage_payments'));
  toggleAllowed('settings-profile-design-card', hasAdminPermission('manage_settings'));
  toggleAllowed('settings-custom-domain-card', hasAdminPermission('manage_settings'));
  toggleAllowed('settings-staff-card', isOwner);
  toggleAllowed('header-add-product', hasAdminPermission('manage_products'));

  if (!hasAdminPermission('manage_payments')) {
    document.getElementById('subscription-card')?.classList.add('hidden');
  }
}

// ═══════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════
function fmt(n) { return 'KES ' + Number(n).toLocaleString('en-KE'); }
function ago(d) {
  const diff = Date.now() - new Date(d).getTime();
  const m = Math.floor(diff / 60000), h = Math.floor(m / 60), days = Math.floor(h / 24);
  return days > 0 ? `${days}d ago` : h > 0 ? `${h}h ago` : m > 0 ? `${m}m ago` : 'just now';
}
function formatStatusLabel(s) {
  const map = {
    PENDING_PAYMENT: 'Pending payment',
    PROCESSING: 'Processing',
    SHIPPED: 'Shipped',
    COMPLETED: 'Delivered',
    CANCELLED: 'Cancelled',
  };
  return map[s] || String(s || '').replace(/_/g, ' ');
}

function statusBadge(s) {
  const cls = { PENDING_PAYMENT: 'badge-status-pending', PROCESSING: 'badge-status-confirmed', SHIPPED: 'badge-status-confirmed', COMPLETED: 'badge-status-completed', CANCELLED: 'badge-status-cancelled' }[s] || 'bg-slate-100 text-slate-600';
  const safeStatus = ['PENDING_PAYMENT', 'PROCESSING', 'SHIPPED', 'COMPLETED', 'CANCELLED'].includes(s) ? s : 'UNKNOWN';
  return `<span class="order-status-pill text-[11px] font-semibold px-2 py-0.5 rounded-full border ${cls}">${escHtml(formatStatusLabel(safeStatus))}</span>`;
}
function showToast(msg, ok = true) {
  const el = document.getElementById('toast-top');
  if (!el) return;
  el.textContent = msg;
  el.className = `text-xs font-semibold px-3 py-1.5 rounded-lg ${ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 3000);
}
function apiErrorMessage(response, fallback) {
  return response.data?.error?.message || response.data?.message || fallback;
}
function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('hidden');
}
function togglePasswordVis(inputId) {
  const inp = document.getElementById(inputId);
  if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
}
function escHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function inlineJs(value) {
  return JSON.stringify(String(value ?? '')).replace(/[<>&"]/g, ch => ({ '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '"': '&quot;' })[ch]);
}

function renderPaginationControls({ containerId, currentPage, totalPages, totalItems, itemsPerPage, onPageChange }) {
  const container = document.getElementById(containerId);
  if (!container) return;
  if (!totalItems || totalPages <= 1) {
    container.innerHTML = '';
    container.classList.add('hidden');
    return;
  }
  container.classList.remove('hidden');

  const startItem = (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, totalItems);

  let pagesHtml = '';
  const maxButtons = 5;
  let startPage = Math.max(1, currentPage - Math.floor(maxButtons / 2));
  let endPage = Math.min(totalPages, startPage + maxButtons - 1);
  if (endPage - startPage + 1 < maxButtons) {
    startPage = Math.max(1, endPage - maxButtons + 1);
  }

  pagesHtml += `
    <button type="button" class="pagination-nav-btn ${currentPage <= 1 ? 'disabled' : ''}" 
      ${currentPage <= 1 ? 'disabled' : `onclick="${onPageChange}(${currentPage - 1})"`}
      aria-label="Previous page">
      <i data-lucide="chevron-left" class="w-4 h-4"></i>
    </button>
  `;

  if (startPage > 1) {
    pagesHtml += `<button type="button" class="pagination-page-btn" onclick="${onPageChange}(1)">1</button>`;
    if (startPage > 2) {
      pagesHtml += `<span class="pagination-ellipsis">…</span>`;
    }
  }

  for (let p = startPage; p <= endPage; p++) {
    pagesHtml += `<button type="button" class="pagination-page-btn ${p === currentPage ? 'active' : ''}" onclick="${onPageChange}(${p})">${p}</button>`;
  }

  if (endPage < totalPages) {
    if (endPage < totalPages - 1) {
      pagesHtml += `<span class="pagination-ellipsis">…</span>`;
    }
    pagesHtml += `<button type="button" class="pagination-page-btn" onclick="${onPageChange}(${totalPages})">${totalPages}</button>`;
  }

  pagesHtml += `
    <button type="button" class="pagination-nav-btn ${currentPage >= totalPages ? 'disabled' : ''}" 
      ${currentPage >= totalPages ? 'disabled' : `onclick="${onPageChange}(${currentPage + 1})"`}
      aria-label="Next page">
      <i data-lucide="chevron-right" class="w-4 h-4"></i>
    </button>
  `;

  container.innerHTML = `
    <div class="admin-pagination-bar">
      <div class="admin-pagination-info">
        Showing <span class="font-bold text-slate-800">${startItem}–${endItem}</span> of <span class="font-bold text-slate-800">${totalItems}</span>
      </div>
      <div class="admin-pagination-controls">
        ${pagesHtml}
      </div>
    </div>
  `;
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function apiFetch(path, opts = {}) {
  const isFormData = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  const headers = isFormData ? { ...(opts.headers || {}) } : { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (tenantSlug) headers['X-Tenant-Slug'] = tenantSlug;
  if (adminAccessToken && path !== '/auth/login') {
    headers.Authorization = `Bearer ${adminAccessToken}`;
  }
  try {
    const r = await fetch(API + path, { cache: opts.cache || 'no-store', ...opts, headers, credentials: 'include' });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && hasSession && path !== '/auth/login' && path !== '/auth/logout') {
      handleLogout('Your session expired. Sign in again to continue.');
    }
    return { ok: r.ok, status: r.status, data };
  } catch (e) {
    return { ok: false, status: 0, data: { message: 'Network error' } };
  }
}

// ═══════════════════════════════════════
// AUTH
// ═══════════════════════════════════════
async function handleLogin(e) {
  e.preventDefault();
  const btn = document.getElementById('login-btn');
  const errEl = document.getElementById('login-error');
  btn.disabled = true;
  btn.innerHTML = '<svg class="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg> Signing in...';
  errEl.classList.add('hidden');

  const r = await apiFetch('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: document.getElementById('login-email').value.trim(),
      password: document.getElementById('login-password').value,
    })
  });

  btn.disabled = false;
  btn.innerHTML = '<i data-lucide="log-in" class="w-4 h-4"></i><span>Sign In to Admin</span>';
  lucide.createIcons();

  const respData = r.data?.data;
  if (!r.ok || !respData?.user || !respData?.accessToken) {
    errEl.textContent = apiErrorMessage(r, 'Invalid email or password.');
    errEl.classList.remove('hidden');
    return;
  }

  const userData = respData.user;
  // OWNER, ADMIN, or STAFF can use this dashboard according to assigned permissions
  if (!['OWNER', 'ADMIN', 'STAFF'].includes(userData?.role)) {
    errEl.textContent = 'You do not have admin access to this store.';
    errEl.classList.remove('hidden');
    return;
  }

  adminAccessToken = respData.accessToken;
  currentAdminUser = userData;
  hasSession = true;
  bootApp(userData);
}

async function handleLogout(message = '') {
  const hadSession = hasSession || Boolean(adminAccessToken);
  adminAccessToken = null;
  currentAdminUser = null;
  hasSession = false;
  if (hadSession && !message) {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
  }
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('login-screen').classList.remove('hidden');
  const errEl = document.getElementById('login-error');
  if (message) {
    errEl.textContent = message;
    errEl.classList.remove('hidden');
  }
}

function loadAdminWorkspaceStylesheet(href, id) {
  if (document.getElementById(id)) return Promise.resolve();
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = resolve;
    link.onerror = resolve;
    document.head.appendChild(link);
  });
}

function loadAdminWorkspaceScript(src) {
  if (document.querySelector(`script[data-admin-workspace-src="${src}"]`)) return Promise.resolve();
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = src;
    script.dataset.adminWorkspaceSrc = src;
    script.onload = resolve;
    script.onerror = resolve;
    document.body.appendChild(script);
  });
}

// ═══════════════════════════════════════
// BOOT
// ═══════════════════════════════════════
async function bootApp(user) {
  currentAdminUser = user || currentAdminUser || null;
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  document.getElementById('app-shell').classList.add('flex');

  const setStoreNames = (name) => {
    ['sidebar-store-name', 'login-store-name', 'mobile-topbar-store-name', 'mobile-welcome-store', 'mobile-menu-store-name'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = name;
    });
    document.title = `${name} — Admin`;
  };

  if (currentAdminUser) {
    const displayName = currentAdminUser.fullName || currentAdminUser.email || 'Owner';
    const sidebarUser = document.getElementById('sidebar-user-name');
    if (sidebarUser) sidebarUser.textContent = displayName;
    const sidebarRole = document.getElementById('sidebar-user-role');
    if (sidebarRole) sidebarRole.textContent = currentAdminUser.role || 'OWNER';
    const mobileUser = document.getElementById('mobile-menu-user-name');
    if (mobileUser) mobileUser.textContent = displayName;
    const mobileRole = document.getElementById('mobile-menu-role-badge');
    if (mobileRole) mobileRole.textContent = currentAdminUser.role === 'STAFF' ? 'Staff' : currentAdminUser.role === 'ADMIN' ? 'Admin' : 'Owner';
  }

  applyRolePermissionsUI();

  const subscription = hasAdminPermission('manage_payments') && typeof loadStoreSubscription === 'function'
    ? await loadStoreSubscription()
    : null;
  const isSuspended = subscription?.storeStatus === 'SUSPENDED';
  if (subscription?.storeName) {
    setStoreNames(subscription.storeName);
  }

  // A suspended store can still reach the admin dashboard to pay and reactivate.
  if (!isSuspended) {
    const profileRes = await apiFetch('/store');
    if (profileRes.ok && profileRes.data?.data) {
      const st = profileRes.data.data;
      tenantInfo = st;
      const name = st.name || tenantSlug || 'My Store';
      setStoreNames(name);
    }
  }

  const isRentalsOnlyWorkspace = Boolean(
    tenantInfo &&
      (tenantInfo.businessType === 'RENTALS' || tenantInfo.settings?.templateId === 'rentals')
  );
  const isRealEstateWorkspace = Boolean(
    tenantInfo &&
      !isRentalsOnlyWorkspace &&
      (tenantInfo.businessType === 'REAL_ESTATE' || tenantInfo.settings?.templateId === 'real-estate')
  );
  if (isRentalsOnlyWorkspace) {
    document.documentElement.setAttribute('data-admin-workspace', 'rentals');
    await Promise.all([
      loadAdminWorkspaceStylesheet('/templates/rentals/admin.css?v=20261203c', 'rentals-admin-styles'),
      loadAdminWorkspaceScript('/templates/rentals/mock-data.js?v=20261203c'),
      loadAdminWorkspaceScript('/templates/rentals/admin.js?v=20261203c'),
    ]);
  } else if (isRealEstateWorkspace) {
    document.documentElement.setAttribute('data-admin-workspace', 'real-estate');
    await Promise.all([
      loadAdminWorkspaceStylesheet('/templates/real-estate/admin.css?v=20261203c', 're-admin-styles'),
      loadAdminWorkspaceStylesheet('/templates/rentals/admin.css?v=20261203c', 'rentals-admin-styles'),
      loadAdminWorkspaceScript('/templates/rentals/mock-data.js?v=20261203c'),
      loadAdminWorkspaceScript('/templates/rentals/admin.js?v=20261203c'),
      loadAdminWorkspaceScript('/templates/real-estate/admin.js?v=20261203c'),
    ]);
  } else {
    document.documentElement.removeAttribute('data-admin-workspace');
  }

  if (!isSuspended && typeof loadDashboard === 'function') {
    await loadDashboard();
  }
  if (isRentalsOnlyWorkspace && window.Store254RentalsAdmin) {
    await window.Store254RentalsAdmin.init(tenantInfo);
  } else if (isRealEstateWorkspace && window.Store254RealEstateAdmin) {
    await window.Store254RealEstateAdmin.init(tenantInfo);
  }
  lucide.createIcons();
}

// ═══════════════════════════════════════
// PASSWORD RECOVERY
// ═══════════════════════════════════════
function openForgotPasswordModal() {
  const modal = document.getElementById('forgot-password-modal');
  if (!modal) return;
  const loginEmail = document.getElementById('login-email')?.value.trim();
  const forgotEmail = document.getElementById('forgot-email');
  if (forgotEmail && loginEmail && loginEmail.includes('@')) {
    forgotEmail.value = loginEmail;
  }
  document.getElementById('forgot-password-success')?.classList.add('hidden');
  document.getElementById('forgot-password-form')?.classList.remove('hidden');
  document.getElementById('forgot-password-error')?.classList.add('hidden');
  modal.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
  forgotEmail?.focus();
}
window.openForgotPasswordModal = openForgotPasswordModal;

async function handleForgotPassword(e) {
  e.preventDefault();
  const btn = document.getElementById('forgot-password-submit-btn');
  const errEl = document.getElementById('forgot-password-error');
  const formEl = document.getElementById('forgot-password-form');
  const successEl = document.getElementById('forgot-password-success');
  const email = document.getElementById('forgot-email')?.value.trim();

  if (!email) return;
  btn.disabled = true;
  btn.innerHTML = '<svg class="animate-spin w-4 h-4 inline-block mr-1.5" viewBox="0 0 24 24" fill="none"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg> Sending...';
  errEl.classList.add('hidden');

  const endpoint = tenantSlug ? '/auth/forgot-password' : '/platform/forgot-password';
  const r = await apiFetch(endpoint, {
    method: 'POST',
    body: JSON.stringify({
      email,
      clientOrigin: window.location.origin
    })
  });

  btn.disabled = false;
  btn.innerHTML = '<i data-lucide="send" class="w-4 h-4"></i><span>Send Reset Link</span>';
  if (typeof lucide !== 'undefined') lucide.createIcons();

  if (!r.ok) {
    errEl.textContent = apiErrorMessage(r, 'Could not process password recovery. Please check the email.');
    errEl.classList.remove('hidden');
    return;
  }

  formEl.classList.add('hidden');
  successEl.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}
window.handleForgotPassword = handleForgotPassword;

function openResetPasswordModal(token = '', email = '') {
  const modal = document.getElementById('reset-password-modal');
  if (!modal) return;
  closeModal('forgot-password-modal');

  const tokenInput = document.getElementById('reset-token');
  const emailInput = document.getElementById('reset-email');
  const otpWrap = document.getElementById('reset-otp-wrap');
  const otpInput = document.getElementById('reset-otp');

  if (tokenInput) tokenInput.value = token || '';
  if (emailInput && email) emailInput.value = email;

  // If there's no direct URL token, show 6-digit OTP input
  if (!token && otpWrap) {
    otpWrap.classList.remove('hidden');
    if (otpInput) otpInput.required = true;
  } else if (otpWrap) {
    otpWrap.classList.add('hidden');
    if (otpInput) otpInput.required = false;
  }

  document.getElementById('reset-password-success')?.classList.add('hidden');
  document.getElementById('reset-password-form')?.classList.remove('hidden');
  document.getElementById('reset-password-error')?.classList.add('hidden');
  modal.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}
window.openResetPasswordModal = openResetPasswordModal;

async function handleResetPassword(e) {
  e.preventDefault();
  const btn = document.getElementById('reset-password-submit-btn');
  const errEl = document.getElementById('reset-password-error');
  const formEl = document.getElementById('reset-password-form');
  const successEl = document.getElementById('reset-password-success');

  const email = document.getElementById('reset-email')?.value.trim();
  const token = document.getElementById('reset-token')?.value.trim();
  const otp = document.getElementById('reset-otp')?.value.trim();
  const newPassword = document.getElementById('reset-new-password')?.value;
  const confirmPassword = document.getElementById('reset-confirm-password')?.value;

  if (newPassword !== confirmPassword) {
    errEl.textContent = 'Passwords do not match. Please re-type your new password.';
    errEl.classList.remove('hidden');
    return;
  }

  if (newPassword.length < 6) {
    errEl.textContent = 'Password must be at least 6 characters long.';
    errEl.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  btn.innerHTML = '<svg class="animate-spin w-4 h-4 inline-block mr-1.5" viewBox="0 0 24 24" fill="none"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg> Updating...';
  errEl.classList.add('hidden');

  const endpoint = tenantSlug ? '/auth/reset-password' : '/platform/reset-password';
  const r = await apiFetch(endpoint, {
    method: 'POST',
    body: JSON.stringify({
      email,
      token: token || undefined,
      otp: otp || undefined,
      newPassword,
    })
  });

  btn.disabled = false;
  btn.innerHTML = '<i data-lucide="check" class="w-4 h-4"></i><span>Save New Password</span>';
  if (typeof lucide !== 'undefined') lucide.createIcons();

  if (!r.ok) {
    errEl.textContent = apiErrorMessage(r, 'Failed to update password. Code or link may have expired.');
    errEl.classList.remove('hidden');
    return;
  }

  formEl.classList.add('hidden');
  successEl.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}
window.handleResetPassword = handleResetPassword;

// Check on load if URL has reset_token
window.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(window.location.search);
  const resetToken = urlParams.get('reset_token') || urlParams.get('token');
  const resetEmail = urlParams.get('email') || '';
  if (resetToken) {
    setTimeout(() => {
      openResetPasswordModal(resetToken, resetEmail);
    }, 150);
  }
});
