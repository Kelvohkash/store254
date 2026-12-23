---
name: store254-manufacturer-images-and-publishing
description: Add multiple reusable manufacturer image links to an existing Store254 draft and publish only the exact product the user explicitly authorizes.
---

1. Use `search_products` then `get_product` to confirm the draft ID, exact model, variant and sellers. Do not change a different model or create a duplicate.
2. Prefer the manufacturer's own global product page and asset library over retailer listings. Select up to five exact-model angles, within the five-image total. Verify the manufacturer provenance and affirmative permission for commercial reuse and linking. An official image, press page, attribution, or a plan to replace it later is not permission. If the manufacturer does not grant the intended reuse and you cannot verify an open license or documented permission, leave it out.
3. Use `add_draft_images` only for approved HTTPS image links, including each official product page, rights link and permission basis. Do not copy photos from retailers or catalogue marketplaces. Keep existing images and the current primary in place; the owner can replace the linked images later in Super Admin. Do not invent license details, download or reupload an external image, or put guessed image links in descriptions.
4. Leave the product unpublished unless the user explicitly directs you to publish that exact item. Then use `publish_comparison_product` for that item only with `confirmPublish: true`. Do not treat approval to deploy the integration or enabling the publisher as a request to publish catalog items. If the tool or permission is missing, report it; never use browser automation or an unrelated admin connection to bypass the grant.
5. Verify the resulting draft and image count or the public product page. Report any skipped images and only say the product was published once you have a confirmed public result.
