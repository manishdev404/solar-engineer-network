import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { loadEnv } from "./core/env/env";
import { answerCache } from "./core/cache/answerCache/answerCache";
import { requireStaff } from "./core/auth/auth";
import { errorHandler } from "./core/errors/errors";
import { requireInternalKey } from "./core/internalKey/internalKey";
import { campaignRoutes } from "./modules/campaigns/routes/campaigns.routes";
import { internalRoutes } from "./modules/internal/routes/internal.routes";
import { mapRoutes } from "./modules/map/routes/map.routes";
import { leadRoutes } from "./modules/leads/routes/leads.routes";
import { publicRoutes } from "./modules/joining/routes/public.routes";
import { testerRoutes } from "./modules/testers/routes/testers.routes";
import { goalRoutes } from "./modules/goals/routes/goals.routes";
import { runRoutes } from "./modules/runs/routes/runs.routes";
import { emailRoutes } from "./modules/emails/routes/emails.routes";
import { learningRoutes } from "./modules/learning/routes/learning.routes";
import { startBackground } from "./modules/background/background";
import { memberChatRoutes, staffChatRoutes } from "./modules/chat/routes/chat.routes";
import { kitRoutes } from "./modules/kit/routes/kit.routes";
import { registrationRoutes } from "./modules/registration/routes/registration.routes";
import { datasetRoutes } from "./modules/datasets/routes/datasets.routes";

const env = loadEnv();
const app = express();
// Railway and Render put one proxy in front; the rate limit needs the caller's address.
app.set("trust proxy", 1);
app.use(cors({ origin: new URL(env.UI_URL).origin }));
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "backend" });
});

app.use("/api", requireStaff, answerCache(), goalRoutes, runRoutes, leadRoutes, datasetRoutes, mapRoutes, campaignRoutes, testerRoutes, emailRoutes, learningRoutes, staffChatRoutes, kitRoutes);
app.use("/internal", requireInternalKey(env.INTERNAL_API_KEY), internalRoutes);
// An open chat asks every few seconds, and several members can share one address. So it has a limit of its own.
app.use("/public/chat", rateLimit({ windowMs: 60_000, limit: 300 }), memberChatRoutes);
app.use("/public", rateLimit({ windowMs: 60_000, limit: 60 }), publicRoutes, registrationRoutes);
app.use(errorHandler);

app.listen(env.PORT, (error) => {
  if (error) throw error;
  console.log(`backend listening on http://localhost:${env.PORT}`);
  startBackground();
});
