ALTER TABLE "books" ADD COLUMN "loan_due_on" TEXT;
CREATE TABLE "loans" (
 "id" TEXT PRIMARY KEY, "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "book_id" TEXT REFERENCES "books"("id") ON DELETE SET NULL, "book_key" TEXT NOT NULL,
 "title" TEXT NOT NULL, "author_name" TEXT NOT NULL, "borrower" TEXT NOT NULL,
 "loaned_on" TEXT, "due_on" TEXT, "returned_at" TIMESTAMP(3), "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "loans_user_id_book_key_idx" ON "loans"("user_id", "book_key");
CREATE UNIQUE INDEX "loans_one_active_copy" ON "loans"("user_id", "book_key") WHERE "returned_at" IS NULL;
