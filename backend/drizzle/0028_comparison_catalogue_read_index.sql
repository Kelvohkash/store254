-- Match the public catalogue's exact ordering, including the stable id tie-break.
-- The old (status, is_featured) index still requires sorting every published row.
CREATE INDEX IF NOT EXISTS comparison_products_catalogue_order_idx
  ON comparison_products(status, is_featured DESC, updated_at DESC, id ASC);
