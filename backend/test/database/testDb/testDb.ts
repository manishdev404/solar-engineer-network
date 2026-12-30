import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const FOLDER = new URL("../../../../supabase/migrations/", import.meta.url);

/** Every migration in the order of its number, as a person runs them. */
export const migrationFiles = () => readdirSync(FOLDER).sort().map((file) => readFileSync(new URL(file, FOLDER), "utf8"));
export const migrationSql = migrationFiles().join("\n");

/** Supabase creates these roles. Here they start with no access to anything. */
export const rolesSql = "create role anon; create role authenticated; create role service_role bypassrls;";

/** A real Postgres in memory, with the same migrations as production. */
export async function createTestDb(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pg_trgm } });
  await db.exec(rolesSql);
  await db.exec(migrationSql);
  return db;
}
