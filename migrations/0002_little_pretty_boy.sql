ALTER TABLE `notes` ADD `is_pinned` integer DEFAULT false;--> statement-breakpoint
ALTER TABLE `notes` ADD `deleted_at` integer;--> statement-breakpoint
CREATE INDEX `deleted_at_idx` ON `notes` (`deleted_at`);