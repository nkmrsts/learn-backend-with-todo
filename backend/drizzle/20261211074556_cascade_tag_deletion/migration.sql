ALTER TABLE "todo_tags"
  DROP CONSTRAINT "todo_tags_tag_id_tags_id_fkey",
  ADD CONSTRAINT "todo_tags_tag_id_tags_id_fkey"
  FOREIGN KEY ("tag_id") REFERENCES "tags"("id")
  ON DELETE CASCADE;
