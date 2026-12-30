import { z } from "zod";

/**
 * One entry of a government list: a contract, a work order or an empanelment. One company can have any number of them.
 * Every value is written as in the list.
 */
export const contractSchema = z.object({
  number: z.string().nullable(),
  work: z.string().nullable(),
  authority: z.string().nullable(),
  value: z.string().nullable(),
  /** The day it was given. Never an end date. */
  date: z.string().nullable(),
});
export type Contract = z.infer<typeof contractSchema>;
