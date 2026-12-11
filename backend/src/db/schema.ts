import {
  integer,
  pgTable,
  text,
  date,
  timestamp,
  primaryKey,
  unique,
  pgEnum,
} from "drizzle-orm/pg-core";

export const tagColor = pgEnum("tag_color", [
  "blue", "green", "orange", "purple", "red", "cyan", "gray",
]);

export const todos = pgTable("todos", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  user_id: integer().notNull(),
  title: text().notNull(),
  completed_at: timestamp({ withTimezone: true }),
  due_date: date(),
  created_at: timestamp({ withTimezone: true }).defaultNow().notNull(),
  updated_at: timestamp({ withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const tags = pgTable(
  "tags",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    user_id: integer().notNull(),
    name: text().notNull(),
    color: tagColor().default("gray").notNull(),
    created_at: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp({ withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [unique("tags_user_id_name_unique").on(table.user_id, table.name)],
);

export const todoTags = pgTable(
  "todo_tags",
  {
    todo_id: integer()
      .notNull()
      .references(() => todos.id, { onDelete: "cascade" }),

    tag_id: integer()
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.todo_id, table.tag_id] })],
);
