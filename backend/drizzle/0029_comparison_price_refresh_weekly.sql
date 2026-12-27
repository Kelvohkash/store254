-- Index the ordered, range-restricted weekly queue. Retain the older index
-- for the previous deployed Worker during the migration/Worker rollout.
CREATE INDEX IF NOT EXISTS comparison_offers_price_refresh_due_idx
ON comparison_offers(coalesce(price_refresh_attempted_at, 0), id)
WHERE product_url IS NOT NULL AND trim(product_url)<>'';
