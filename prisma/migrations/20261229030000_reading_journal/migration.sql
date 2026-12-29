CREATE TABLE "journal_entries" (
 "id" TEXT NOT NULL, "user_id" TEXT NOT NULL, "book_id" TEXT, "book_key" TEXT NOT NULL,
 "session_id" TEXT, "session_key" TEXT, "request_id" TEXT NOT NULL, "title" TEXT NOT NULL,
 "author_name" TEXT NOT NULL, "isbn13" TEXT, "kind" TEXT NOT NULL, "text" TEXT NOT NULL,
 "page" INTEGER, "chapter" TEXT, "version" INTEGER NOT NULL DEFAULT 0,
 "deleted_at" TIMESTAMP(3), "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updated_at" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "journal_entries_kind_check" CHECK ("kind" IN ('THOUGHT','QUOTE','QUESTION','SUMMARY')),
 CONSTRAINT "journal_entries_page_check" CHECK ("page" IS NULL OR ("page" >= 0 AND "page" <= 1000000))
);
CREATE UNIQUE INDEX "journal_entries_user_id_request_id_key" ON "journal_entries"("user_id", "request_id");
CREATE INDEX "journal_entries_user_id_created_at_idx" ON "journal_entries"("user_id", "created_at");
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "reading_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
