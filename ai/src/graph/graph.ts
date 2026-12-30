import { type BaseCheckpointSaver, END, START, StateGraph } from "@langchain/langgraph";
import { getSaver } from "../core/checkpoints/checkpoints";
import { loadEnv } from "../core/env/env";
import { logger } from "../core/log/log";
import { completeFromMap } from "../map/completeFromMap/completeFromMap";
import type { Lead } from "../core/lead/lead";
import { analystNode } from "../nodes/analyst/analystNode";
import { campaignNode } from "../nodes/campaign/campaignNode";
import { planNode } from "../nodes/plan/planNode";
import { scoutNode } from "../nodes/scout/scoutNode";
import { knownNode } from "../nodes/known/knownNode";
import { pickNode } from "../nodes/pick/pickNode";
import { createFetcher } from "../tools/safeFetch/safeFetch";
import { enrichLeads } from "../websites/enrichLeads/enrichLeads";
import { RunState, type State, type Update } from "./state/state";
import { messageOf } from "../core/util/util";

type Node = (state: State) => Promise<Update>;

function logged(name: string, summary: string, node: Node): Node {
  return async (state) => {
    const log = logger(state.runId, name);
    const started = Date.now();
    await log("started", summary);
    try {
      return await node(state);
    } catch (error) {
      await log("failed", messageOf(error), { durationMs: Date.now() - started });
      throw error;
    }
  };
}

async function enrichNode({ runId, settled }: State): Promise<Update> {
  const wanted = (lead: Lead) => !settled?.includes(lead.id) && !lead.closed_as;
  await completeFromMap(runId, { wanted });
  await enrichLeads(runId, createFetcher({ maxPages: loadEnv().MAX_PAGES_PER_RUN }), { wanted });
  return {};
}

const afterPick = ({ stopReason, currentPlan }: State) => (!stopReason && currentPlan?.wantsCampaign ? "campaign" : END);

export function buildGraph(checkpointer: BaseCheckpointSaver) {
  return new StateGraph(RunState)
    .addNode("plan", logged("plan", "Reading the goal and choosing sources", planNode))
    .addNode("known", logged("known", "Looking in our own database first", knownNode))
    .addNode("scout", logged("scout", "Looking for businesses", scoutNode))
    .addNode("enrich", logged("enrich", "Completing the details of each business", enrichNode))
    .addNode("analyst", logged("analyst", "Checking each business", analystNode))
    .addNode("pick", logged("pick", "Choosing the best companies", pickNode))
    .addNode("campaign", logged("campaign", "Writing the campaign", campaignNode))
    .addEdge(START, "plan")
    .addConditionalEdges("plan", ({ stopReason }) => (stopReason ? END : "known"), ["known", END])
    .addConditionalEdges("known", ({ enough }) => (enough ? "pick" : "scout"), ["pick", "scout"])
    .addEdge("scout", "enrich")
    .addEdge("enrich", "analyst")
    .addEdge("analyst", "pick")
    .addConditionalEdges("pick", afterPick, ["campaign", END])
    .addEdge("campaign", END)
    .compile({ checkpointer });
}

let graph: Promise<ReturnType<typeof buildGraph>> | undefined;

function getGraph() {
  graph ??= getSaver().then(buildGraph).catch((error: unknown) => {
    graph = undefined; // so the next run tries to connect again
    throw error;
  });
  return graph;
}

const configOf = (runId: string) => ({ configurable: { thread_id: runId } });

/** Prepares a finished goal for its campaign. The companies are chosen again first, because some may have joined since. */
export async function wantCampaign(runId: string, load: () => Promise<ReturnType<typeof buildGraph>> = getGraph): Promise<string> {
  const app = await load();
  const { values } = await app.getState(configOf(runId)) as { values: Partial<State> };
  if (!values.goal || !values.currentPlan) throw new Error("This goal can no longer be continued. Please start it again.");
  await app.updateState(configOf(runId), { currentPlan: { ...values.currentPlan, wantsCampaign: true }, stopReason: null }, "analyst");
  return values.goal;
}

/** Runs a goal. Returns a problem, or null when the drafts are ready. */
export async function runGoal(runId: string, goal: string, chosen: string | null, load: () => Promise<ReturnType<typeof buildGraph>> = getGraph): Promise<string | null> {
  const app = await load();
  const config = configOf(runId);
  // If a node is still waiting, this is a retry: continue there instead of starting again.
  const unfinished = (await app.getState(config)).next.length > 0;
  const result = await app.invoke(unfinished ? null : { runId, goal, chosen, currentPlan: null, settled: [], enough: false, stopReason: null }, config);
  return result.stopReason;
}
