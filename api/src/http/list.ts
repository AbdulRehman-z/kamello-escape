import { z } from "zod";

export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().min(1).max(200).optional(),
});

export const offset = (page: number, limit: number) => (page - 1) * limit;

export const pageMeta = (page: number, limit: number, total: number) => ({ page, limit, total });

// Turns user text into a safe ILIKE "contains" pattern.
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
