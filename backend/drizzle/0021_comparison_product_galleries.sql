ALTER TABLE `comparison_products` ADD `image_urls` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
UPDATE `comparison_products` SET `image_urls` = json_array(`image_url`) WHERE `image_url` IS NOT NULL AND `image_url` <> '';
