import { z } from "zod";

const ids = z.array(z.uuid()).max(30);

/** Lists by their id, and map extractions by the id of their run. */
export const goalSourcesSchema = z.object({ datasetIds: ids.default([]), runIds: ids.default([]) });
export type GoalSources = z.infer<typeof goalSourcesSchema>;

/** Without any source the whole country of our data is searched, and what is missing is fetched. */
export const newGoalSchema = goalSourcesSchema.extend({ goal: z.string().trim().min(5).max(1000) });
export type NewGoal = z.input<typeof newGoalSchema>;

export const hasSources = ({ datasetIds, runIds }: GoalSources) => datasetIds.length + runIds.length > 0;
