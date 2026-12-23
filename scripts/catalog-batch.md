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
