CREATE TABLE `annotations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`material_id` integer NOT NULL,
	`selected_text` text NOT NULL,
	`start_offset` integer NOT NULL,
	`end_offset` integer NOT NULL,
	`note` text NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP),
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE INDEX `idx_annotations_material_id` ON `annotations` (`material_id`);--> statement-breakpoint
CREATE TABLE `expressions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`phrase` text NOT NULL,
	`type` text,
	`note` text,
	`source` text,
	`added` text DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE TABLE `materials` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`content` text,
	`size` integer,
	`added` text DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE TABLE `pronunciations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`word` text NOT NULL,
	`part_of_speech` text DEFAULT '',
	`phonetic_text` text DEFAULT '',
	`audio_url` text NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pronunciations_audio_url_unique` ON `pronunciations` (`audio_url`);--> statement-breakpoint
CREATE TABLE `submissions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task` integer,
	`topic` text,
	`essay` text,
	`scores` text,
	`date` text DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE TABLE `vocab_drafts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entry_group_id` text,
	`word` text NOT NULL,
	`context` text DEFAULT '',
	`draft_payload` text NOT NULL,
	`status` text DEFAULT 'pending',
	`created_at` text DEFAULT (CURRENT_TIMESTAMP),
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE TABLE `words` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`word` text NOT NULL,
	`pos` text,
	`hint` text,
	`def` text,
	`ex` text,
	`tags` text DEFAULT '[]',
	`added` text DEFAULT (CURRENT_TIMESTAMP),
	`part_of_speech` text,
	`ielts_usage` text,
	`register` text,
	`chinese_meaning` text,
	`english_definition` text,
	`example_sentence` text,
	`collocations` text,
	`synonyms` text,
	`notes` text,
	`source` text,
	`pronunciation_id` integer,
	`updated_at` text
);
--> statement-breakpoint
CREATE TABLE `writing_revisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`submission_id` integer NOT NULL,
	`revision_type` text NOT NULL,
	`selected_text` text,
	`replacement_text` text,
	`note` text,
	`start_offset` integer NOT NULL,
	`end_offset` integer NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP),
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE INDEX `idx_writing_revisions_submission_id` ON `writing_revisions` (`submission_id`);