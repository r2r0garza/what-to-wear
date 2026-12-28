ALTER TABLE `ideas` ADD `mannequin_id` text;--> statement-breakpoint
ALTER TABLE `ideas` ADD `mannequin_status` text DEFAULT 'idle' NOT NULL;