CREATE TABLE "reading_items" (
 "id" TEXT PRIMARY KEY, "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "work_id" TEXT NOT NULL REFERENCES "works"("id") ON DELETE RESTRICT,
 "identity" TEXT NOT NULL, "import_key" TEXT, "request_id" TEXT NOT NULL,
 "format" TEXT NOT NULL CHECK ("format" IN ('PRINT','EBOOK','AUDIO')),
 "access" TEXT NOT NULL CHECK ("access" IN ('BORROWED','LIBRARY','DIGITAL')),
 "isbn13" TEXT, "cover_url" TEXT, "total_units" INTEGER CHECK ("total_units" BETWEEN 1 AND 1000000),
 "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[], "reading_status" "ReadingStatus" NOT NULL DEFAULT 'UNREAD',
 "version" INTEGER NOT NULL DEFAULT 0, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "reading_items_user_id_identity_key" ON "reading_items"("user_id","identity");
CREATE UNIQUE INDEX "reading_items_user_id_import_key_key" ON "reading_items"("user_id","import_key");
CREATE UNIQUE INDEX "reading_items_user_id_request_id_key" ON "reading_items"("user_id","request_id");
ALTER TABLE "reading_sessions" ALTER COLUMN "book_id" DROP NOT NULL;
ALTER TABLE "reading_sessions" ADD COLUMN "reading_item_id" TEXT REFERENCES "reading_items"("id") ON DELETE CASCADE;
ALTER TABLE "reading_sessions" ADD CONSTRAINT "reading_sessions_one_parent" CHECK (("book_id" IS NOT NULL)::int + ("reading_item_id" IS NOT NULL)::int = 1);
CREATE UNIQUE INDEX "reading_sessions_reading_item_id_import_key_key" ON "reading_sessions"("reading_item_id","import_key");
CREATE UNIQUE INDEX "reading_items_one_active_read" ON "reading_sessions"("reading_item_id") WHERE "finished_at" IS NULL AND "finished_on" IS NULL;
ALTER TABLE "journal_entries" ADD COLUMN "reading_item_id" TEXT REFERENCES "reading_items"("id") ON DELETE SET NULL;
