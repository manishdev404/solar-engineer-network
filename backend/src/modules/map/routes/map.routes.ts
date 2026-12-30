import { mapAnswerSchema, mapSearchSchema, type MapSearchResult, saveFromMapSchema } from "@testabc/shared";
import { Router } from "express";
import { callAi } from "../../../core/aiClient/aiClient";
import { markKnown } from "../knownFirms/knownFirms";
import { saveFromMap } from "../saveFromMap/saveFromMap";

export const mapRoutes = Router();

/** The AI service waits up to 20 seconds for a map that is still being downloaded. */
const SEARCH_MS = 60_000;

/** POST and not GET, because it can start the download of a map. It saves nothing. */
mapRoutes.post("/map/search", async (req, res) => {
  const answer = mapAnswerSchema.parse(await callAi("/map/search", mapSearchSchema.parse(req.body), SEARCH_MS));
  const result: MapSearchResult = answer.ready ? { ready: true, firms: await markKnown(answer.firms) } : answer;
  res.json(result);
});

mapRoutes.post("/map/save", async (req, res) => {
  res.status(201).json({ runId: await saveFromMap(saveFromMapSchema.parse(req.body), req.userId) });
});
