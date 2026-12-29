ALTER TABLE "books" ADD COLUMN "edition_pages" INTEGER;
ALTER TABLE "books" ADD CONSTRAINT "books_edition_pages_check" CHECK ("edition_pages" IS NULL OR "edition_pages" BETWEEN 1 AND 1000000);
