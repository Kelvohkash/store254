---
name: store254-find-seller-offers
description: Find verified Kenyan sellers for an exact product already in Store254, avoid duplicate listings, and add the new offers to the right comparison.
---

1. Use `search_products` then `get_product`. Confirm the exact brand, full model code, size, year and suffix before using the product ID. Do not merge regional variants or similar titles. If there is no exact match, report it rather than attaching an offer to the wrong product.
2. Check direct retailer product pages and retailer feeds. Read the current KES price, stock, seller and specific variant. For marketplaces identify the actual merchant. Skip out-of-stock, stale, conflicting and VAT-exclusive listings unless the seller displays an unambiguous VAT-inclusive price. Keep delivery and condition unspecified when not known. Never contact sellers or connect seller accounts.
3. Compare to existing offers. Keep one offer per seller and listing, retain SKU and variant URL parameters, and skip copied storefronts or mismatched bundles. Do not overwrite the user's current offers.
4. When requested to save, use `add_draft_seller_offers` for an existing draft. For an already-published product use `submit_seller_prices` with a contact email approved for this review; the prices remain pending until approved. If a tool is unavailable, report the limitation; do not recreate the product or bypass the review queue.
5. Read back the product or review receipts. Report the count actually added or queued, and keep drafts, pending offers and public listings distinct.
