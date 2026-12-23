ALTER TABLE comparison_offers ADD delivery text DEFAULT 'UNSPECIFIED' NOT NULL;
--> statement-breakpoint
ALTER TABLE comparison_offers ADD condition text DEFAULT 'UNSPECIFIED' NOT NULL;
--> statement-breakpoint
CREATE TABLE comparison_submissions (
  id text PRIMARY KEY NOT NULL,
  product_id text NOT NULL REFERENCES comparison_products(id) ON DELETE CASCADE,
  offer_data text NOT NULL,
  contact_email text NOT NULL,
  status text DEFAULT 'PENDING' NOT NULL,
  created_at integer NOT NULL,
  reviewed_at integer
);
--> statement-breakpoint
CREATE INDEX comparison_submissions_status_idx ON comparison_submissions(status, created_at);
