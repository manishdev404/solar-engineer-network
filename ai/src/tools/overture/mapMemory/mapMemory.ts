import { z } from "zod";

export const mapMemoryShape = {
  /** For a small server: the memory in MB that the open map may use for its data. It then also works with one thread. */
  MAP_MEMORY_MB: z.coerce.number().int().min(100).max(4000).optional(),
};
const schema = z.object(mapMemoryShape);

/** The options of DuckDB: the given ones, or less if this server has little memory. */
export function mapMemory(usual: { memory_limit: string; threads: string }, source: NodeJS.ProcessEnv = process.env) {
  const { MAP_MEMORY_MB } = schema.parse({ MAP_MEMORY_MB: source.MAP_MEMORY_MB?.trim() || undefined });
  return MAP_MEMORY_MB ? { memory_limit: `${MAP_MEMORY_MB}MB`, threads: "1" } : usual;
}
