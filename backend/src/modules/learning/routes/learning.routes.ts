import { Router } from "express";
import { z } from "zod";
import { audit, db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { idParam } from "../../../core/params/params";
import { allLessons, campaignResults } from "../collect/collect";
import { effectOf } from "../effect/effect";
import { learnNow } from "../learnNow/learnNow";

export const learningRoutes = Router();
const ROUNDS_SHOWN = 20;

learningRoutes.get("/learning", async (_req, res) => {
  const [lessons, results, rounds] = await Promise.all([
    allLessons(), campaignResults(),
    must(db().from("learning_rounds").select("id, summary, input, added, retired, refused, created_at").order("created_at", { ascending: false }).limit(ROUNDS_SHOWN)),
  ]);
  res.json({ lessons: lessons.map((lesson) => ({ ...lesson, ...effectOf(lesson, results) })), rounds });
});

learningRoutes.post("/learning/run", async (req, res) => {
  res.json(await learnNow(req.userId ?? "system"));
});

/** A person always has the last word about a lesson. */
learningRoutes.post("/learning/lessons/:id", async (req, res) => {
  const id = idParam(req);
  const { on } = z.object({ on: z.boolean() }).parse(req.body);
  const change = { status: on ? "active" : "off", status_reason: `Switched ${on ? "on" : "off"} by a person` };
  const changed = await maybe(db().from("lessons").update(change).eq("id", id).select("id").maybeSingle());
  if (!changed) throw new AppError(404, "NOT_FOUND", "Lesson not found.");
  await audit(req.userId ?? "system", on ? "lesson_on" : "lesson_off", "lesson", id);
  res.json({ ok: true });
});
