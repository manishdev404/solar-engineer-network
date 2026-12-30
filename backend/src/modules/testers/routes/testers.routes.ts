import { newTesterSchema } from "@testabc/shared";
import { Router } from "express";
import { audit, db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { isAllowedTester } from "../../campaigns/mailer/mailer";
import { normalizeName } from "../../leads/normalize/normalize";

export const testerRoutes = Router();

testerRoutes.get("/testers", async (_req, res) => {
  res.json(await must(db().from("businesses").select("id, name, email, language, kind, opted_out_at")
    .eq("is_test", true).order("created_at")));
});

testerRoutes.post("/testers", async (req, res) => {
  const tester = newTesterSchema.parse(req.body);
  if (!isAllowedTester(tester.email)) {
    throw new AppError(403, "NOT_ALLOWED", "This email is not in ALLOWED_TEST_EMAILS.");
  }
  const existing = await maybe(db().from("businesses").select("id").eq("is_test", true).is("copy_of", null).eq("email", tester.email).limit(1).maybeSingle());
  if (existing) throw new AppError(409, "TESTER_EXISTS", "This tester was already added.");
  const row = await must(db().from("businesses").insert({
    ...tester, name_normalized: normalizeName(tester.name), is_test: true,
  }).select("id").single());
  await audit(req.userId ?? "system", "add_tester", "business", row.id);
  res.status(201).json(row);
});
