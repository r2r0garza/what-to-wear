CREATE TABLE `inspirations` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`is_picture` integer DEFAULT false NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`tips` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`approved_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `inspirations_user` ON `inspirations` (`user_id`);