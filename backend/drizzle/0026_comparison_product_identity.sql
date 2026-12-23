ALTER TABLE comparison_products ADD COLUMN brand TEXT;
--> statement-breakpoint
ALTER TABLE comparison_products ADD COLUMN model TEXT;
--> statement-breakpoint
ALTER TABLE comparison_products ADD COLUMN variant TEXT;
--> statement-breakpoint
ALTER TABLE comparison_products ADD COLUMN canonical_key TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX comparison_products_canonical_identity_idx
  ON comparison_products(canonical_key) WHERE canonical_key IS NOT NULL;
--> statement-breakpoint
CREATE INDEX comparison_products_normalized_title_idx
  ON comparison_products(lower(replace(replace(replace(replace(replace(replace(replace(replace(trim(replace(replace(replace(title, char(9), ' '), char(10), ' '), char(13), ' ')), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')));
--> statement-breakpoint
CREATE TRIGGER comparison_products_unique_title_on_insert
  BEFORE INSERT ON comparison_products
  WHEN EXISTS (
    SELECT 1 FROM comparison_products AS existing
    WHERE lower(replace(replace(replace(replace(replace(replace(replace(replace(trim(replace(replace(replace(existing.title, char(9), ' '), char(10), ' '), char(13), ' ')), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')) = lower(replace(replace(replace(replace(replace(replace(replace(replace(trim(replace(replace(replace(NEW.title, char(9), ' '), char(10), ' '), char(13), ' ')), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '))
      AND (existing.canonical_key IS NULL OR NEW.canonical_key IS NULL)
  )
  BEGIN
    SELECT RAISE(ABORT, 'STORE254_DUPLICATE_COMPARISON_TITLE');
  END;
--> statement-breakpoint
CREATE TRIGGER comparison_products_unique_title_on_rename
  BEFORE UPDATE OF title ON comparison_products
  WHEN lower(replace(replace(replace(replace(replace(replace(replace(replace(trim(replace(replace(replace(OLD.title, char(9), ' '), char(10), ' '), char(13), ' ')), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')) <> lower(replace(replace(replace(replace(replace(replace(replace(replace(trim(replace(replace(replace(NEW.title, char(9), ' '), char(10), ' '), char(13), ' ')), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '))
    AND EXISTS (
      SELECT 1 FROM comparison_products AS existing
      WHERE existing.id <> OLD.id
        AND lower(replace(replace(replace(replace(replace(replace(replace(replace(trim(replace(replace(replace(existing.title, char(9), ' '), char(10), ' '), char(13), ' ')), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')) = lower(replace(replace(replace(replace(replace(replace(replace(replace(trim(replace(replace(replace(NEW.title, char(9), ' '), char(10), ' '), char(13), ' ')), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '))
        AND (existing.canonical_key IS NULL OR NEW.canonical_key IS NULL)
    )
  BEGIN
    SELECT RAISE(ABORT, 'STORE254_DUPLICATE_COMPARISON_TITLE');
  END;
