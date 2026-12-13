CREATE TABLE `analysis_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`image_id` text NOT NULL,
	`state` text DEFAULT 'queued' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`lease_token` text,
	`lease_until` integer,
	`error` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `bridge_status` (
	`id` text PRIMARY KEY NOT NULL,
	`last_seen` integer NOT NULL,
	`ready` integer DEFAULT 0 NOT NULL
);
