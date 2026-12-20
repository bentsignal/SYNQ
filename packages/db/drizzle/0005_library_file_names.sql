CREATE TABLE `file_moves` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`table_name` text NOT NULL,
	`row_id` integer NOT NULL,
	`column_name` text NOT NULL,
	`kind` text NOT NULL,
	`from_path` text NOT NULL,
	`to_path` text NOT NULL,
	CONSTRAINT "file_moves_kind_check" CHECK("file_moves"."kind" IN ('move', 'cover'))
);
--> statement-breakpoint
ALTER TABLE `albums` ADD `artwork_path` text;--> statement-breakpoint
ALTER TABLE `artists` ADD `artwork_path` text;--> statement-breakpoint
ALTER TABLE `playlists` ADD `artwork_path` text;--> statement-breakpoint
ALTER TABLE `songs` ADD `artwork_path` text;