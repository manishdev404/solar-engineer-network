import { expect, it } from "vitest";
import { createTestDb } from "../testDb/testDb";

it("lets only the backend's role use the tables", async () => {
  const db = await createTestDb();
  await db.exec("insert into businesses (name, name_normalized) values ('a', 'a')");

  await db.exec("set role service_role");
  expect((await db.query("select 1 from businesses")).rows).toHaveLength(1);
  await db.exec("insert into audit_log (actor, action, entity) values ('system', 'x', 'y')");
  await db.query("select * from find_duplicates('a', null, null, null, null)");
  await db.query("select * from leaderboard");

  for (const role of ["anon", "authenticated"]) {
    await db.exec(`reset role; set role ${role}`);
    await expect(db.query("select 1 from businesses")).rejects.toThrow(/permission denied/);
  }

  // Even if someone later grants access to the public roles, row level security must hide every row.
  await db.exec("reset role; grant usage on schema public to anon, authenticated; grant select, insert on all tables in schema public to anon, authenticated;");
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    expect((await db.query("select 1 from businesses")).rows).toHaveLength(0);
    expect((await db.query("select 1 from leaderboard")).rows).toHaveLength(0);
    await expect(db.exec("insert into businesses (name, name_normalized) values ('b', 'b')")).rejects.toThrow(/row-level security/);
    await db.exec("reset role");
  }
  const open = await db.query("select tablename from pg_tables where schemaname = 'public' and not rowsecurity");
  expect(open.rows).toEqual([]);
}, 30_000);
