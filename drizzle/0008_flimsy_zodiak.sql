CREATE TABLE `tryouts` (
	`piece_id` text PRIMARY KEY NOT NULL,
	`event` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`verdict` text DEFAULT '' NOT NULL,
	`looks` text DEFAULT '[]' NOT NULL,
	`started_at` integer NOT NULL,
	FOREIGN KEY (`piece_id`) REFERENCES `pieces`(`id`) ON UPDATE no action ON DELETE cascade
);
