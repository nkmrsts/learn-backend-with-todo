import { z } from "@hono/zod-openapi";

export const IdParamSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, {
      message: "id must be an integer",
    })
    .refine((value) => Number(value) > 0, {
      message: "id must be greater than 0",
    })
    .openapi({
      param: {
        name: "id",
        in: "path",
      },
      example: "1",
    }),
});

export const GetTodosQuerySchema = z.object({
  is_done: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  tag_id: z.coerce.number().int().positive().optional(),
  q: z.string().optional(),
  sort: z.enum(["due_date", "created_at", "completed_at"]).optional(),
  order: z.enum(["asc", "desc"]).optional(),
});
