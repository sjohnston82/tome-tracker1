ALTER TABLE "books"
  ADD COLUMN "shelf_location" TEXT,
  ADD COLUMN "format" TEXT,
  ADD COLUMN "condition" TEXT,
  ADD COLUMN "purchase_price_cents" INTEGER,
  ADD COLUMN "currency" VARCHAR(3),
  ADD COLUMN "personal_notes" TEXT,
  ADD COLUMN "loaned_to" TEXT,
  ADD COLUMN "loaned_at" DATE;
ALTER TABLE "books" ADD CONSTRAINT "books_purchase_price_nonnegative" CHECK ("purchase_price_cents" IS NULL OR "purchase_price_cents" >= 0);
CREATE TABLE "undo_actions" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "reverted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "undo_actions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "undo_actions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "undo_actions_user_id_expires_at_idx" ON "undo_actions"("user_id", "expires_at");
