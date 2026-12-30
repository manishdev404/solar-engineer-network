import { z } from "zod";

/** The database checks this limit again, together with every other reward of the same person. */
export const KIT_LIMIT = 1000;
const rupees = z.number().int().min(0).max(KIT_LIMIT);

export const kitSchema = z.object({
  items: z.array(z.object({ name: z.string().trim().min(2).max(60), price: rupees })).max(12),
  delivery: rupees,
}).refine((kit) => kitCost(kit) <= KIT_LIMIT, { path: ["items"], message: `the whole kit must not cost more than Rs ${KIT_LIMIT}, delivery included` });
export interface Kit { items: { name: string; price: number }[]; delivery: number }

export const kitCost = ({ items, delivery }: Kit): number => items.reduce((sum, item) => sum + item.price, delivery);
