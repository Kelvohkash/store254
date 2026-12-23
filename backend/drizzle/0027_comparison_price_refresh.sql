ALTER TABLE comparison_offers ADD COLUMN price_checked_at INTEGER;
ALTER TABLE comparison_offers ADD COLUMN price_refresh_attempted_at INTEGER;
ALTER TABLE comparison_offers ADD COLUMN price_refresh_status TEXT;
CREATE INDEX comparison_offers_price_refresh_idx ON comparison_offers(price_refresh_attempted_at, id) WHERE product_url IS NOT NULL;
