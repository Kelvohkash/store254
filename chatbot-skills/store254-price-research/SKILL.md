---
name: store254-price-research
description: Research specific products and Kenyan seller prices, then produce a Store254 comparison import JSON file for one or multiple products.
---

# Store254 price research

Use when the user names products to research for Store254 price comparisons.

## Research

1. Identify the exact model, variant, size and condition for each requested product. Ask only if ambiguity would mix different products.
2. Browse current Kenyan seller listings. Prefer direct product pages with visible KES prices and availability. Compare multiple independent sellers when available.
3. Record each seller's displayed price, direct URL, delivery availability and condition. Record county, constituency and area for local offers when the listing states them. Never infer a branch location from a seller's headquarters.
4. Exclude unavailable listings and prices that cannot be verified. Mark unknown condition or delivery as UNSPECIFIED. Do not invent prices, locations, URLs or images.
5. Write one title and one concise factual description per distinct product. Keep variants separate. Never collect, generate, attach or include product images or image URLs. The user will add photos manually in Store254.

## Output

Read [references/import-format.json](references/import-format.json) for the import schema and [references/example.json](references/example.json) for an illustrative example. Produce a UTF-8 JSON file with a products array, even for one product. Use integer KES prices and set status to DRAFT. Omit imageUrl, imageUrls and any other image fields entirely, even when a seller page provides them. Use ONLINE, PHYSICAL or BOTH for offerType. Local offers need coverage LOCAL and countyName; locationName can contain the constituency and area. Physical offers need an address or phone. Online and BOTH offers need a productUrl.

Validate the JSON and check every offer against the requested variant. If research access is unavailable, say so and do not fabricate an import file. Report any products with no verifiable offers separately. Include source links and the research date in the accompanying message. Save the file if file tools are available, otherwise provide its complete JSON for download or copying. Store254 administrators import drafts in Super Admin → Comparisons → Import products from JSON and review them before publishing.
