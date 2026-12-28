CREATE TABLE IF NOT EXISTS comparison_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  product_id TEXT NOT NULL REFERENCES comparison_products(id) ON DELETE CASCADE,
  reviewer_key TEXT NOT NULL,
  display_name TEXT NOT NULL CHECK(length(display_name) BETWEEN 2 AND 60),
  rating INTEGER NOT NULL CHECK(typeof(rating)='integer' AND rating BETWEEN 1 AND 5),
  body TEXT NOT NULL CHECK(length(body) BETWEEN 10 AND 1000),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  UNIQUE(product_id, reviewer_key)
);
CREATE INDEX IF NOT EXISTS comparison_reviews_public_idx ON comparison_reviews(product_id,status,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS comparison_reviews_moderation_idx ON comparison_reviews(status,created_at DESC,id DESC);
