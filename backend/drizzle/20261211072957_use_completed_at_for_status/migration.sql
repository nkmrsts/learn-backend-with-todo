UPDATE "todos"
SET "completed_at" = CURRENT_TIMESTAMP
WHERE "is_done" = true
  AND "completed_at" IS NULL;
--> statement-breakpoint
ALTER TABLE "todos" DROP COLUMN "is_done";
