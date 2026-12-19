ALTER TABLE `songs` ADD `apple_music_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `songs_apple_music_id_idx` ON `songs` (`apple_music_id`) WHERE "songs"."apple_music_id" IS NOT NULL;