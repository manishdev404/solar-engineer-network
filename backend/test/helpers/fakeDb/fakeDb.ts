export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;

const valueOf = (row: Row, column: string): unknown => {
  const [name = "", key] = column.split("->>");
  const value = key ? (row[name] as Row | null)?.[key] : row[name];
  return key && value !== undefined && value !== null ? String(value) : value;
};
let ids = 0;

/** A small stand-in for Supabase that really filters and changes rows, and gives the rows as they are, with `count` for a head question. */
export function fakeDb(tables: Tables) {
  const from = (table: string) => {
    const all = (tables[table] ??= []);
    let rows = [...all];
    let change: Row | undefined;
    let head = false;
    let gone = false;
    const answer = () => {
      if (gone) for (const row of rows) all.splice(all.indexOf(row), 1);
      if (change) for (const row of rows) Object.assign(row, change);
      // A copy, because a real answer does not change when the table does.
      return rows.map((row) => ({ ...row }));
    };
    const where = (keep: (row: Row) => boolean) => { rows = rows.filter(keep); return chain; };
    const add = (row: Row, unique: string[] = []) => {
      const known = unique.length > 0 && all.some((one) => unique.every((column) => one[column] === row[column]));
      rows = known ? [] : [{ id: `${table}${++ids}`, created_at: new Date().toISOString(), ...row }];
      all.push(...rows);
      return chain;
    };
    const addAll = (row: Row | Row[], unique?: string[]) => {
      if (!Array.isArray(row)) return add(row, unique);
      const added = row.flatMap((one) => { add(one, unique); return rows; });
      rows = added;
      return chain;
    };
    const chain = {
      select: (_columns?: string, options?: { head?: boolean }) => { head = options?.head ?? false; return chain; },
      eq: (column: string, value: unknown) => where((row) => valueOf(row, column) === value),
      is: (column: string, value: unknown) => where((row) => (row[column] ?? null) === value),
      in: (column: string, values: unknown[]) => where((row) => values.includes(row[column])),
      not: (column: string, _is: string, value: unknown) => where((row) => (row[column] ?? null) !== value),
      neq: (column: string, value: unknown) => where((row) => row[column] !== value),
      gt: (column: string, value: string | number) => where((row) => (row[column] as string | number) > value),
      order: (column: string, { ascending = true } = {}) => {
        rows.sort((a, b) => ((a[column] as string) > (b[column] as string) ? 1 : -1) * (ascending ? 1 : -1));
        return chain;
      },
      limit: (count: number) => { rows = rows.slice(0, count); return chain; },
      range: (first: number, last: number) => { rows = rows.slice(first, last + 1); return chain; },
      update: (values: Row) => { change = values; return chain; },
      insert: (row: Row | Row[]) => addAll(row),
      delete: () => { gone = true; return chain; },
      upsert: (row: Row | Row[], { onConflict = "" } = {}) => addAll(row, onConflict ? onConflict.split(",") : Array.isArray(row) ? undefined : Object.keys(row)),
      single: async () => answer()[0], maybeSingle: async () => answer()[0] ?? null,
      then: (done: (result: unknown) => unknown, failed?: (error: unknown) => unknown) =>
        Promise.resolve().then(() => (head ? { count: rows.length, error: null } : answer())).then(done, failed),
    };
    return chain;
  };
  return { from, rpc: async () => [] as unknown[] };
}

export const plainAnswers = { must: async (query: unknown) => query, maybe: async (query: unknown) => query };
