import { z } from "zod";

const count = z.coerce.number().int().min(1).max(100);

/**
 * How much of each kind of work runs at the same time. Most work only waits for somebody else, so much of it fits together.
 * The defaults are for a small computer. A bigger server can take more, see .env.example.
 */
export const atOnceShape = {
  /** Companies in each of the steps "websites" and "check". They mostly wait for websites and the AI. */
  COMPANIES_AT_ONCE: count.default(10),
  /** Pieces of one list that the AI reads. */
  LIST_PIECES_AT_ONCE: count.default(8),
  /** Companies that are written to the database. */
  SAVES_AT_ONCE: count.default(5),
  /** Pages in the real browser. This is heavy work for this computer. */
  BROWSERS_AT_ONCE: count.default(3),
  /** Questions to LLM_PROVIDER, because it limits the words per minute. NVIDIA and Gemini have their own limit per minute. */
  AI_AT_ONCE: count.default(4),
};
const schema = z.object(atOnceShape);

/** The service checks these values when it starts, together with all the others. */
export const atOnce = () => schema.parse(Object.fromEntries(Object.entries(process.env).filter(([, value]) => value?.trim())));
