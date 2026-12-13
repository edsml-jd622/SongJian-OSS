CREATE TABLE `files` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`mime` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `records` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`date` text NOT NULL,
	`status` text DEFAULT '计划中' NOT NULL,
	`detail` text DEFAULT '{}' NOT NULL,
	`image_id` text,
	`published` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
