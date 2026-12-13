CREATE TABLE `photo_storage` (
	`id` text PRIMARY KEY NOT NULL,
	`origin` text,
	`enabled` integer DEFAULT 0 NOT NULL,
	`archive_enabled` integer DEFAULT 0 NOT NULL,
	`last_seen` integer,
	`ready` integer DEFAULT 0 NOT NULL,
	`free_bytes` integer
);
--> statement-breakpoint
ALTER TABLE `files` ADD `original_sha` text;--> statement-breakpoint
ALTER TABLE `files` ADD `original_bytes` integer;--> statement-breakpoint
ALTER TABLE `files` ADD `display_key` text;--> statement-breakpoint
ALTER TABLE `files` ADD `display_sha` text;--> statement-breakpoint
ALTER TABLE `files` ADD `display_bytes` integer;--> statement-breakpoint
ALTER TABLE `files` ADD `archived_sha` text;--> statement-breakpoint
ALTER TABLE `files` ADD `archived_at` text;--> statement-breakpoint
ALTER TABLE `files` ADD `cloud_original` integer DEFAULT 1 NOT NULL;