CREATE TABLE `idea_requests` (
	`user_id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`kind` text NOT NULL,
	`event` text NOT NULL,
	`weather` text NOT NULL,
	`dare` text NOT NULL,
	`pins` text NOT NULL,
	`idea_id` text,
	`change` text DEFAULT '' NOT NULL,
	`status` text NOT NULL,
	`started_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `ideas` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`event` text NOT NULL,
	`pieces` text NOT NULL,
	`title` text NOT NULL,
	`why` text NOT NULL,
	`twist` text NOT NULL,
	`how` text NOT NULL,
	`gap` text NOT NULL,
	`position` integer NOT NULL,
	`shown` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ideas_user` ON `ideas` (`user_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `users` ADD `style_notes` text DEFAULT '' NOT NULL;