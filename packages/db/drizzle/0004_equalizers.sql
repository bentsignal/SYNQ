CREATE TABLE `album_equalizers` (
	`album_id` integer PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`curve` text,
	FOREIGN KEY (`album_id`) REFERENCES `albums`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "album_equalizers_mode_check" CHECK("album_equalizers"."mode" IN ('global', 'custom', 'off'))
);
--> statement-breakpoint
CREATE TABLE `song_equalizers` (
	`song_id` integer PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`curve` text,
	FOREIGN KEY (`song_id`) REFERENCES `songs`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "song_equalizers_mode_check" CHECK("song_equalizers"."mode" IN ('album', 'global', 'custom', 'off'))
);
