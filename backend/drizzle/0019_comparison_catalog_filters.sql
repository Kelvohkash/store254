ALTER TABLE `comparison_products` ADD `slug` text;
--> statement-breakpoint
ALTER TABLE `comparison_products` ADD `category_id` text;
--> statement-breakpoint
ALTER TABLE `comparison_products` ADD `attributes` text DEFAULT '{}' NOT NULL;
--> statement-breakpoint
UPDATE `comparison_products` SET `slug` = 'product-' || substr(`id`, 1, 8) WHERE `slug` IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX `comparison_products_slug_unique` ON `comparison_products` (`slug`);
--> statement-breakpoint
CREATE TABLE `comparison_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`filters` text DEFAULT '[]' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `comparison_categories_slug_unique` ON `comparison_categories` (`slug`);
