import { z } from "@hono/zod-openapi";
import { tagColor } from "../db/schema.js";

export const TagColorSchema = z.enum(tagColor.enumValues).openapi("TagColorSchema");

export const TagSchema = z
  .object({
    id: z.number().openapi({
      example: 1,
    }),
    user_id: z.number().openapi({
      example: 1,
    }),
    name: z.string().openapi({
      example: "勉強",
    }),
    color: TagColorSchema.nullable(),
    created_at: z.string().openapi({
      example: "2026-08-27T12:34:56.000Z",
    }),
    updated_at: z.string().openapi({
      example: "2026-08-27T12:34:56.000Z",
    }),
  })
  .openapi("TagSchema");

// リクエストモデル
export const CreateTagSchema = z
  .object({
    user_id: z.number().int().positive(),
    name: z.string().refine((value) => value.trim().length > 0, {
      message: "name must not be empty",
    }),
    color: TagColorSchema.nullable().optional(),
  })
  .openapi("CreateTagSchema");

export const UpdateTagSchema = z
  .object({
    name: z
      .string()
      .refine((value) => value.trim().length > 0, {
        message: "name must not be empty",
      })
      .optional(),
    color: TagColorSchema.nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: "At least one field must be provided",
  })
  .openapi("UpdateTagSchema");

// レスポンスモデル
export const TagsSchema = z
  .array(
    TagSchema.extend({
      usage_count: z.number().int().nonnegative().openapi({
        example: 3,
      }),
    }).openapi("TagWithUsageCountSchema"),
  )
  .openapi("TagsSchema");
