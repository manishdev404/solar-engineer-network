import { MAX_UPLOAD_MB, newDatasetSchema, runDatasetSchema, testDatasetSchema } from "@testabc/shared";
import { raw, Router } from "express";
import { z } from "zod";
import { filePath, idParam } from "../../../core/params/params";
import { fileLink, storeFile } from "../files/files.service";
import { addDataset, approveDataset, listDatasets, runDataset, testDataset } from "../service/datasets.service";

export const datasetRoutes = Router();

datasetRoutes.get("/datasets", async (_req, res) => {
  res.json(await listDatasets());
});

datasetRoutes.post("/datasets", async (req, res) => {
  res.status(201).json(await addDataset(newDatasetSchema.parse(req.body), req.userId ?? "system"));
});

/** The file itself is the body. The dataset is then added like any other, with the address we return. */
datasetRoutes.post("/dataset-files", raw({ type: "application/octet-stream", limit: `${MAX_UPLOAD_MB}mb` }), async (req, res) => {
  const { filename } = z.object({ filename: z.string().min(1).max(300) }).parse(req.query);
  res.status(201).json(await storeFile(filename, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)));
});

datasetRoutes.get("/dataset-files/:id/:name", async (req, res) => {
  res.json({ url: await fileLink(filePath(req.params)) });
});

datasetRoutes.post("/datasets/:id/test", async (req, res) => {
  res.json(await testDataset(idParam(req), testDatasetSchema.parse(req.body)));
});

datasetRoutes.post("/datasets/:id/approve", async (req, res) => {
  await approveDataset(idParam(req), req.userId ?? "system");
  res.json({ ok: true });
});

datasetRoutes.post("/datasets/:id/run", async (req, res) => {
  res.status(201).json({ runId: await runDataset(idParam(req), runDatasetSchema.parse(req.body).filter, req.userId) });
});
