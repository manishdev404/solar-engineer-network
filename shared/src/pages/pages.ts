import { z } from "zod";

/** How many entries a person can choose to see at once. */
export const PAGE_SIZES = [5, 10, 20, 30, 40, 50, 70, 100] as const;
export const DEFAULT_PAGE_SIZE = 10;

export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(100).default(DEFAULT_PAGE_SIZE),
});
export type PageChoice = z.infer<typeof pageSchema>;

/** `page` is the one that was really given, because the list can have become shorter. `total` counts all pages. */
export interface Page<T> { rows: T[]; total: number; page: number }

export const lastPage = (total: number, size: number) => Math.max(1, Math.ceil(total / size));

/** One page of a list that is here already. */
export function pageOf<T>(all: T[], { page, size }: PageChoice): Page<T> {
  const real = Math.min(page, lastPage(all.length, size));
  return { rows: all.slice((real - 1) * size, real * size), total: all.length, page: real };
}
