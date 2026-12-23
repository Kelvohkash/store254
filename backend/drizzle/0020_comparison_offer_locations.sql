ALTER TABLE `comparison_offers` ADD `coverage` text DEFAULT 'GLOBAL' NOT NULL;
--> statement-breakpoint
ALTER TABLE `comparison_offers` ADD `county_id` text;
--> statement-breakpoint
ALTER TABLE `comparison_offers` ADD `county_name` text;
--> statement-breakpoint
ALTER TABLE `comparison_offers` ADD `location_id` text;
--> statement-breakpoint
ALTER TABLE `comparison_offers` ADD `location_name` text;
--> statement-breakpoint
UPDATE `comparison_offers` SET `coverage` = 'LOCAL' WHERE `offer_type` = 'PHYSICAL';
--> statement-breakpoint
CREATE INDEX `comparison_offers_coverage_county_idx` ON `comparison_offers` (`coverage`,`county_id`);
