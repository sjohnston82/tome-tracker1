CREATE TABLE "reading_time" (
 "id" TEXT PRIMARY KEY, "session_id" TEXT NOT NULL REFERENCES "reading_sessions"("id") ON DELETE CASCADE,
 "request_id" TEXT NOT NULL, "seconds" INTEGER NOT NULL CHECK ("seconds" BETWEEN 1 AND 28800),
 "began_at" TIMESTAMP(3) NOT NULL, "ended_at" TIMESTAMP(3) NOT NULL,
 "start_page" INTEGER CHECK ("start_page" BETWEEN 0 AND 1000000), "end_page" INTEGER CHECK ("end_page" BETWEEN 0 AND 1000000),
 "source" TEXT NOT NULL DEFAULT 'measured' CHECK ("source" IN ('measured','manual')),
 "version" INTEGER NOT NULL DEFAULT 0,
 CONSTRAINT "reading_time_interval" CHECK ("ended_at" >= "began_at"),
 CONSTRAINT "reading_time_pages" CHECK (("start_page" IS NULL AND "end_page" IS NULL) OR ("start_page" IS NOT NULL AND "end_page" >= "start_page"))
);
CREATE UNIQUE INDEX "reading_time_session_id_request_id_key" ON "reading_time"("session_id", "request_id");
