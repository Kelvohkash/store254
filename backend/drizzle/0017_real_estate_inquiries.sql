CREATE TABLE IF NOT EXISTS `tenant_inquiries` (
  `id` text PRIMARY KEY NOT NULL,
  `tenant_id` text NOT NULL REFERENCES `tenants`(`id`) ON DELETE CASCADE,
  `item_id` text REFERENCES `items`(`id`) ON DELETE SET NULL,
  `item_title` text,
  `inquiry_type` text DEFAULT 'SITE_VISIT' NOT NULL,
  `customer_name` text NOT NULL,
  `customer_phone` text NOT NULL,
  `customer_email` text,
  `preferred_date` text,
  `preferred_time` text,
  `guests_count` integer,
  `pickup_point` text,
  `budget_kes` integer,
  `preferred_location` text,
  `property_type` text,
  `message` text,
  `status` text DEFAULT 'NEW' NOT NULL,
  `created_at` integer DEFAULT (unixepoch()) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `tenant_inquiries_tenant_created_idx` ON `tenant_inquiries` (`tenant_id`, `created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `tenant_inquiries_tenant_status_idx` ON `tenant_inquiries` (`tenant_id`, `status`);
