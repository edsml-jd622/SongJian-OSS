CREATE TABLE `health_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`payload_hash` text NOT NULL,
	`raw_payload` text NOT NULL,
	`kind` text NOT NULL,
	`schema_version` text NOT NULL,
	`query_start` text NOT NULL,
	`query_end` text NOT NULL,
	`received_at` text NOT NULL,
	`exported_at` text NOT NULL,
	`state` text NOT NULL,
	`write_nonce` text NOT NULL,
	`sample_count` integer NOT NULL,
	`accepted_count` integer DEFAULT 0 NOT NULL,
	`duplicate_count` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `health_batches_received_idx` ON `health_batches` (`received_at`);--> statement-breakpoint
CREATE TABLE `health_devices` (
	`id` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`token_hash` text NOT NULL,
	`revoked` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`last_seen` text,
	`rate_window` integer DEFAULT 0 NOT NULL,
	`rate_count` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `health_devices_token_hash_unique` ON `health_devices` (`token_hash`);--> statement-breakpoint
CREATE TABLE `health_samples` (
	`id` text PRIMARY KEY NOT NULL,
	`first_batch_id` text NOT NULL,
	`metric` text NOT NULL,
	`raw_sample` text NOT NULL,
	`start_utc` text,
	`end_utc` text,
	`unit` text,
	`source` text,
	`identity_quality` text NOT NULL,
	`quality_flags` text NOT NULL,
	`received_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `health_samples_metric_idx` ON `health_samples` (`metric`);--> statement-breakpoint
CREATE INDEX `health_samples_batch_idx` ON `health_samples` (`first_batch_id`);