ALTER TABLE `ai_providers` ADD `image_model` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_settings` ADD `clean_up` text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE `pieces` ADD `clean_status` text DEFAULT 'idle' NOT NULL;--> statement-breakpoint
ALTER TABLE `pieces` ADD `clean_id` text;--> statement-breakpoint
ALTER TABLE `pieces` ADD `show_clean` integer DEFAULT true NOT NULL;