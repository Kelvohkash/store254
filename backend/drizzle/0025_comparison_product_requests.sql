CREATE TABLE comparison_product_requests (
  id TEXT PRIMARY KEY NOT NULL,
  dedupe_key TEXT NOT NULL,
  title TEXT NOT NULL,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  variant TEXT,
  category TEXT NOT NULL,
  seller_name TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0 AND price <= 100000000),
  condition TEXT NOT NULL DEFAULT 'UNSPECIFIED',
  delivery TEXT NOT NULL DEFAULT 'UNSPECIFIED',
  product_url TEXT,
  phone TEXT,
  location TEXT,
  contact_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  product_id TEXT REFERENCES comparison_products(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER
);
--> statement-breakpoint
CREATE UNIQUE INDEX comparison_product_requests_dedupe_idx ON comparison_product_requests(dedupe_key);
--> statement-breakpoint
CREATE INDEX comparison_product_requests_review_idx ON comparison_product_requests(status, created_at);
