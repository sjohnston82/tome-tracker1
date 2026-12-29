ALTER TABLE "reading_sessions" ADD COLUMN "finished_on" TEXT, ADD COLUMN "source" TEXT NOT NULL DEFAULT 'manual', ADD COLUMN "import_key" TEXT;
ALTER TABLE "reading_sessions" ADD CONSTRAINT "reading_sessions_completion_kind" CHECK ("finished_at" IS NULL OR "finished_on" IS NULL);
ALTER TABLE "reading_sessions" ADD CONSTRAINT "reading_sessions_finished_on_date" CHECK ("finished_on" IS NULL OR "finished_on" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$');
CREATE UNIQUE INDEX "reading_sessions_book_id_import_key_key" ON "reading_sessions"("book_id", "import_key");
DROP INDEX "reading_sessions_one_active";
CREATE UNIQUE INDEX "reading_sessions_one_active" ON "reading_sessions"("book_id") WHERE "finished_at" IS NULL AND "finished_on" IS NULL;
ALTER TABLE "reading_reflections" DROP CONSTRAINT "reading_reflections_rating_check";
ALTER TABLE "reading_reflections" ADD CONSTRAINT "reading_reflections_rating_check" CHECK ("rating" IS NULL OR ("rating" >= 0.25 AND "rating" <= 5 AND "rating" * 4 = FLOOR("rating" * 4)));
