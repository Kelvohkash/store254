# Store254 frontend

Store254 is a product-first price marketplace: one catalog product, multiple seller offers, direct seller contact.

- Public homepage: index.html, styles/price-marketplace.css, scripts/price-marketplace.js.
- Categories: scripts/storefront/marketplace-categories.json (shared with catalog search logic).
- Product detail, sitemap and SSR: src/comparison-page.ts and src/worker.ts.
- Admin: super-admin.html, scripts/admin/comparisons-admin.js. New model requests remain private until reviewed.
- Product requests and offer submissions go through /api/platform/comparisons; no new cart, checkout or store registrations.
- Old tenant/order access is isolated for historical records only. The old public storefront is retired; Git retains its prior history. Do not remove migrations, OAuth, media, or payment callbacks when pruning legacy code.

Run backend tests/product-first-marketplace.test.ts and tests/product-first-ui.test.ts, comparison and canonical identity tests before release.
