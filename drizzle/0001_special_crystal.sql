CREATE TABLE `ai_calls` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` text,
	`task` text NOT NULL,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ai_calls_created` ON `ai_calls` (`created_at`);--> statement-breakpoint
CREATE TABLE `ai_providers` (
	`id` text PRIMARY KEY NOT NULL,
	`encrypted_key` text,
	`base_url` text DEFAULT '' NOT NULL,
	`describe_model` text DEFAULT '' NOT NULL,
	`outfit_model` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ai_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`daily_limit` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `pieces` ADD `describe_status` text DEFAULT 'done' NOT NULL;