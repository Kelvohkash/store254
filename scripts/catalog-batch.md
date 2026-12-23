# Store254 reviewed catalogue batches

Use the publisher-scoped MCP `apply_verified_catalog_batch` to send up to ten existing exact products per call. The generic catalogue connection cannot call it. Read the product and verify seller prices/current stock before constructing a plan. A batch cannot create new products, revise a published seller price directly, or publish a product without at least one approved image and seller offer. Each item has its own outcome, so successful records are not repeated to fix a blocked one.

- `offers`: direct, exact Kenyan retailer listings; draft products only. Published products still require `submit_seller_prices` and review.
- `icecat`: exact brand/MPN with documented rights and an already staged eligible gallery; original licensed bytes are preserved.
- `manufacturerImages`: explicitly reusable images accepted by the existing draft-image validator; provide the verified rights URL.
- `ailyons`: exact official Kenyan collection model and product page, with owner-confirmed written rights. For each asset, the server confirms the official page actually references the official CDN and requests WebP using the product preset (720px, quality 82/74/66, target 150 KiB). Copyright removals revoke the affected source. The confidential contract is not required in the plan or repository.
- `confirmPublish: true`: only when the user explicitly authorized that product; if omitted, the operation never changes visibility.

Example dry run: `node scripts/store254-catalog-batch.mjs --plan reviewed-plan.json`

To apply, use a legitimately obtained, publisher-scoped OAuth access token in the environment as `STORE254_PUBLISHER_ACCESS_TOKEN` and pass `--apply`. Never copy browser cookies, ChatGPT connector secrets or tokens from another application. An AI agent with the authorized connector can call the same batch tool directly.

Use the exact product ID and title returned by Store254. Example plan:
```json
{"products":[{"productId":"<confirmed-id>","expectedTitle":"<confirmed-title>","ailyons":{"model":"<exact-model>","manufacturerPage":"https://ailyons.com/products/<model>","imageUrls":["<official-cdn-url>"],"confirmWrittenDisplayRights":true}}]}
```

The command is idempotent for the same verified listing or manufacturer source. Read the individual result and get_product readback before reporting completion.

## Ailyons Kenya catalogue

The owner-authorized manufacturer importer creates photo-ready DRAFT products without requiring invented seller offers. It confirms the displayed manufacturer title, exact model code and product-gallery asset paths. Legacy numeric aliases are flagged for review.

Inventory the public Kenya catalogue and produce a reviewed import plan:
```
node scripts/inventory-ailyons-kenya.mjs --out reviewed-ailyons.json --confirm-owner-rights
```
Resume a partial scan after any source rate limit has cleared using `--resume --limit 20`. Verified source pages are skipped and new ones checked one at a time at a paced interval. An optional `--catalogue <json-file>` uses an existing inventory instead of rereading the collection. Never retry on 403/429 in the same run or switch networks to bypass source restrictions.

Only pass the rights flag when the owner explicitly confirmed written permission for the official Ailyons Kenya collection. The plan contains public manufacturer source URLs, not the confidential agreement. Review the accompanying issues file and avoid duplicate variants. To create unpublished drafts via a legitimately authorized publisher-scoped OAuth token, also pass `--apply`, or call `import_ailyons_catalog_drafts` from the existing publisher connection in batches of up to five verified entries. No product is made public by the importer.
