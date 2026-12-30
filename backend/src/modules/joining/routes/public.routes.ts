import { benefitFor } from "@testabc/shared";
import { Router } from "express";
import { z } from "zod";
import { db, must } from "../../../core/db/db";
import { districtSpellings } from "../../leads/placeFilter/placeFilter";

export const publicRoutes = Router();

publicRoutes.get("/leaderboard", async (req, res) => {
  // One district, or every district of a state, separated by commas. Members have no state of their own.
  const { districts } = z.object({ districts: z.string().max(3000).optional() }).parse(req.query);
  let query = db().from("leaderboard").select("district, display_name, points, position");
  const places = districtSpellings(districts?.split(",") ?? []);
  if (places.length > 0) query = query.in("district", places);
  const rows = await must(query.order("district").order("position").limit(200));
  res.json(rows.map((row) => ({ ...row, benefit: benefitFor(row.points) })));
});
