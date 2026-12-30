import { registrationFormSchema } from "@testabc/shared";
import { Router } from "express";
import { leave, openRegistration, register } from "../service/registration.service";

/** Open to whoever has the link. */
export const registrationRoutes = Router();

registrationRoutes.get("/registration/:token", async (req, res) => {
  res.json(await openRegistration(req.params.token));
});

registrationRoutes.post("/registration/:token", async (req, res) => {
  res.status(201).json(await register(req.params.token, registrationFormSchema.parse(req.body)));
});

registrationRoutes.post("/registration/:token/opt-out", async (req, res) => {
  await leave(req.params.token);
  res.json({ ok: true });
});
