CREATE TABLE `comparison_products` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`image_url` text,
	`market_price` integer,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`is_featured` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `comparison_products_status_featured_idx` ON `comparison_products` (`status`,`is_featured`);
--> statement-breakpoint
CREATE TABLE `comparison_offers` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`seller_name` text NOT NULL,
	`price` integer NOT NULL,
	`offer_type` text NOT NULL,
	`product_url` text,
	`address` text,
	`contact_phone` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `comparison_products`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `comparison_offers_product_idx` ON `comparison_offers` (`product_id`,`sort_order`);
