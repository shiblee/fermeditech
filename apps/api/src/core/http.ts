import type { Request } from "express";
import { z } from "zod";
import { badRequest } from "./errors.js";

export const parseBody = <T extends z.ZodType>(schema: T, req: Request): z.infer<T> => schema.parse(req.body);
export const parseQuery = <T extends z.ZodType>(schema: T, req: Request): z.infer<T> => schema.parse(req.query);

export const uuidParam = (req: Request, name = "id"): string => {
  const value = req.params[name];
  if (typeof value !== "string" || !z.uuid().safeParse(value).success) throw badRequest(`Invalid ${name}`);
  return value;
};

export const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().max(200).optional(),
  sort: z.string().max(40).optional(),
});

export const paged = <T>(items: T[], total: number, page: number, pageSize: number) => ({
  items,
  total,
  page,
  pageSize,
  pageCount: Math.max(1, Math.ceil(total / pageSize)),
});
