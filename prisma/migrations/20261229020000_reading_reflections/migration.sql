CREATE TABLE "reading_reflections" (
  "id" TEXT NOT NULL, "user_id" TEXT NOT NULL, "work_id" TEXT NOT NULL,
  "session_id" TEXT, "read_key" TEXT NOT NULL DEFAULT 'overall', "rating" DOUBLE PRECISION,
  "reflection" TEXT NOT NULL DEFAULT '', "recommend" BOOLEAN, "source" TEXT NOT NULL DEFAULT 'manual',
  "version" INTEGER NOT NULL DEFAULT 0, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "reading_reflections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "reading_reflections_rating_check" CHECK ("rating" IS NULL OR ("rating" >= 0.5 AND "rating" <= 5 AND "rating" * 2 = FLOOR("rating" * 2)))
);
CREATE UNIQUE INDEX "reading_reflections_user_id_work_id_read_key_key" ON "reading_reflections"("user_id", "work_id", "read_key");
ALTER TABLE "reading_reflections" ADD CONSTRAINT "reading_reflections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reading_reflections" ADD CONSTRAINT "reading_reflections_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "works"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reading_reflections" ADD CONSTRAINT "reading_reflections_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "reading_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
