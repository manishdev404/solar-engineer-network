import { chatPostSchema } from "@testabc/shared";
import { Router } from "express";
import { z } from "zod";
import { hideMessage, memberOf, readChat, writeChat } from "../service/chat.service";

/** For members. The token in the address says who they are. */
export const memberChatRoutes = Router();

memberChatRoutes.get("/:token", async (req, res) => {
  res.json(await readChat(await memberOf(req.params.token)));
});

memberChatRoutes.post("/:token", async (req, res) => {
  const { body } = chatPostSchema.parse(req.body);
  await writeChat(await memberOf(req.params.token), body);
  res.status(201).json({ ok: true });
});

/** For our own team, behind the login. */
export const staffChatRoutes = Router();

staffChatRoutes.get("/chat", async (req, res) => {
  res.json(await readChat({ staffId: req.userId! }));
});

staffChatRoutes.post("/chat", async (req, res) => {
  await writeChat({ staffId: req.userId! }, chatPostSchema.parse(req.body).body);
  res.status(201).json({ ok: true });
});

staffChatRoutes.post("/chat/:id/hide", async (req, res) => {
  await hideMessage(z.coerce.number().int().positive().parse(req.params.id), req.userId!);
  res.json({ ok: true });
});
