CREATE TABLE `health_column_files` (
	`device_id` text NOT NULL,
	`snapshot_id` text NOT NULL,
	`run_id` text NOT NULL,
	`kind` text NOT NULL,
	`sha` text NOT NULL,
	`object_key` text NOT NULL,
	`bytes` integer NOT NULL,
	`metadata` text NOT NULL,
	`metric` text NOT NULL,
	PRIMARY KEY(`device_id`, `snapshot_id`, `kind`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `health_column_files_metric_unique` ON `health_column_files` (`device_id`,`run_id`,`metric`,`kind`);--> statement-breakpoint
CREATE TABLE `health_column_parts` (
	`device_id` text NOT NULL,
	`snapshot_id` text NOT NULL,
	`run_id` text NOT NULL,
	`mapping_key` text NOT NULL,
	`mapping_sha` text NOT NULL,
	`batch_index` text NOT NULL,
	`batch_count` integer NOT NULL,
	`sample_count` integer NOT NULL,
	`skipped_count` integer NOT NULL,
	`next_batch` integer DEFAULT 0 NOT NULL,
	`accepted_count` integer DEFAULT 0 NOT NULL,
	`duplicate_count` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`device_id`, `snapshot_id`)
);
--> statement-breakpoint
CREATE TABLE `health_column_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`created_at` text NOT NULL,
	`manifest_sha` text,
	`manifest_key` text,
	`state` text DEFAULT 'receiving' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `health_column_runs_device_idx` ON `health_column_runs` (`device_id`,`state`);
