ALTER TABLE "todos" ADD COLUMN "completed_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "todos"
SET "completed_at" = CURRENT_TIMESTAMP
WHERE "is_done" = true
  AND "completed_at" IS NULL;
