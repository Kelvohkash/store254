# Store254: product-first price marketplace

Store254 is the brand. Public product discovery is about one catalog product and multiple competing seller offers, with direct seller contact. It is not a checkout marketplace or a storefront builder.

## Current public workflow
- Browse the shared catalog, choose a broad category or subcategory, search the exact manufacturer model, compare listed prices nationwide or within a county.
- If the product exists, use its offer submission form. If it is missing, submit a model request with a seller price and contact for private review. There is no auto-publication.
- A matching brand, full manufacturer model and meaningful variant form a canonical identity for catalog products. Exact duplicates are rejected across Super Admin and MCP. Old records without a verified identity remain editable pending enrichment; do not merge variants or infer their model numbers.
- Buyers purchase directly from the seller. Store254 does not process new orders or hold buyer funds.

## Deliberate removals
Legacy public storefront pages, cart/checkout UI, owner store-building flows, quick-sell/ride scripts, storefront-specific public templates, and obsolete public storefront SSR have been removed from the active web app. Old public storefront routes return 410; root stores/directory requests redirect to the new catalogue. New legacy store creation, checkout and quick-sell POST requests return 410, including previously cached clients. The new catalog has its own lean CSS and JavaScript.

## Historical compatibility and rollout
Existing comparisons, approved offers, draft research, product media, copyright reports, MCP OAuth, admin access, and database migration history are preserved. Old test-era data and private historical order/payment callback handling are retained until an explicit audited archival/purge. This avoids orphaning media, disabling OAuth, or deleting valuable catalog work. Migrations 0025 (model requests) and 0026 (identity) are additive. Do not run a seed or perform blanket deletes.

## Next
- Enrich verified identities for legacy comparison drafts and published products; review duplicate suspects before merging.
- Expand verified seller offers and maintain price freshness; mark stale or unconfirmed prices and distinguish conditions and variants.
- Add a lightweight verified seller offer management experience only where necessary; private product requests are the initial onboarding workflow.
- Treat genuinely unique properties/used one-offs separately rather than merging unrelated items into a manufactured-product identity.
- Evaluate buyer-to-seller contacts and price accuracy before adding paid upgrades.
