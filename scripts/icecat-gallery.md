# Open Icecat gallery staging (Store254)

Run from the root of the existing Store254 repository. Default mode is a read-only exact-model coverage check; adding --upload writes only to the private R2 staging prefix.

Example:

    node scripts/stage-icecat-gallery.mjs --brand Epson --mpn C11CJ67418 --limit 3
    node scripts/stage-icecat-gallery.mjs --brand Epson --mpn C11CJ67418 --limit 3 --upload

The script requires the registered free Open Icecat Channel Partner account and an authenticated Store254 Wrangler session for R2 uploads. The account username is non-secret; no account password or API/content token goes into Git. Use manufacturer part numbers for the exact intended market. A mapped but different part code, protected asset, partner-exclusive gallery, non-product image, unexpected host, invalid MIME type or wrong byte size is rejected. The limit is 1–5 images per model.

R2 keys are nested under icecat-staging/v1/{brand}/{part-number}/ with a separate manifest recording original Icecat asset ID, updated timestamp, SHA-256, byte count, source path and the license. Neither the current Store254 two-segment public media route nor a public R2 custom domain serves this nested private staging prefix. Do not make the bucket publicly accessible.

Nothing is attached to product listings or published by this script. Before serving staged images publicly through Store254, verify each product's exact market identity, distribution entitlement and continuing source rights, preserve the license/attribution and disclaimer beside the licensed images, keep Store254's independent seller data separate, and implement revocation/takedown handling. Do not feed Icecat content into a generative AI workflow. Use only the publisher's authorized catalog review/publish flow; never bypass it.

Source documentation:
- https://iceclog.com/manual-for-icecat-json-product-requests/
- https://iceclog.com/open-content-license/
- https://iceclog.com/open-icecat-fair-use-policy/