import { kitSchema } from "@testabc/shared";
import { Router } from "express";
import { idParam } from "../../../core/params/params";
import { markPosted, readKit, saveKit } from "../service/kit.service";

export const kitRoutes = Router();

kitRoutes.get("/kit", async (_req, res) => {
  res.json(await readKit());
});

kitRoutes.put("/kit", async (req, res) => {
  await saveKit(kitSchema.parse(req.body), req.userId ?? "system");
  res.json({ ok: true });
});

kitRoutes.post("/leads/:id/kit/posted", async (req, res) => {
  await markPosted(idParam(req), req.userId ?? "system");
  res.json({ ok: true });
});
