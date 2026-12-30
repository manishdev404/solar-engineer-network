import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { followChanges } from "../cache/tableChanges/tableChanges";
import { loadEnv } from "../env/env";

let client: SupabaseClient | undefined;

/** Created on first use, so tests can import services without any settings. */
export function db(): SupabaseClient {
  const env = loadEnv();
  return (client ??= createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: followChanges() },
  }));
}

export class DbError extends Error {
  constructor(message: string, readonly code: string | undefined) {
    super(message);
  }
}

interface DbResult<T> {
  data: T;
  error: { message: string; code?: string } | null;
}

/** Supabase returns errors instead of throwing them. This makes them impossible to miss. */
export async function must<T>(query: PromiseLike<DbResult<T>>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw new DbError(error.message, error.code);
  return data as NonNullable<T>;
}

/** For writes that return nothing, and reads where "not found" is normal. */
export async function maybe<T>(query: PromiseLike<DbResult<T>>): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw new DbError(error.message, error.code);
  return data;
}

export async function audit(
  actor: string, action: string, entity: string, entityId: string | null,
  detail: Record<string, unknown> = {},
): Promise<void> {
  await maybe(db().from("audit_log").insert({ actor, action, entity, entity_id: entityId, detail }));
}
