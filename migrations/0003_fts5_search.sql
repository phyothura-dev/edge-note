CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
	title,
	content,
	slug,
	content='notes',
	content_rowid='id',
	tokenize='unicode61'
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notes_fts_ai AFTER INSERT ON notes BEGIN
	INSERT INTO notes_fts(rowid, title, content, slug)
	VALUES (new.id, COALESCE(new.title, ''), new.content, COALESCE(new.slug, ''));
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notes_fts_ad AFTER DELETE ON notes BEGIN
	INSERT INTO notes_fts(notes_fts, rowid, title, content, slug)
	VALUES ('delete', old.id, COALESCE(old.title, ''), old.content, COALESCE(old.slug, ''));
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS notes_fts_au AFTER UPDATE ON notes BEGIN
	INSERT INTO notes_fts(notes_fts, rowid, title, content, slug)
	VALUES ('delete', old.id, COALESCE(old.title, ''), old.content, COALESCE(old.slug, ''));
	INSERT INTO notes_fts(rowid, title, content, slug)
	VALUES (new.id, COALESCE(new.title, ''), new.content, COALESCE(new.slug, ''));
END;
--> statement-breakpoint
INSERT INTO notes_fts(notes_fts) VALUES('rebuild');
