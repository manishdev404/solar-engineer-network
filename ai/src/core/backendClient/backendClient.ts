import {
  activeLessonSchema, type CheckInput, datasetSchema, knownSchema, type LeadDetails, pickedSchema, type RunStep,
  type RunUpdate, type SaveLead, type SegmentDraft, type SourceRecipe, suggestionSchema,
} from "@testabc/shared";
import { z } from "zod";
import { loadEnv } from "../env/env";
import { leadSchema } from "../lead/lead";
import { BACKEND_GONE } from "../steps/steps";
import { sleep } from "../util/util";

const RETRY_DELAYS_MS = [500, 1000, 2000, 4000, 8000];
const NEVER_REACHED = ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"];

/** The backend answered and said no. Not retried, because the answer would be the same. */
export class BackendError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

const causeCode = (error: unknown): string => {
  const cause = error instanceof Error ? error.cause : null;
  return cause && typeof cause === "object" && "code" in cause ? String(cause.code) : "";
};

async function call<T>(
  method: string, path: string, schema: z.ZodType<T>, body?: unknown,
  // Repeating a request that did arrive could save it twice. Set for calls where that matters.
  { onlyIfNeverReached = false, retries = RETRY_DELAYS_MS.length } = {},
): Promise<T> {
  const env = loadEnv();
  for (let attempt = 0; ; attempt++) {
    let response: Response;
    let text: string;
    try {
      response = await fetch(new URL(`/internal${path}`, env.BACKEND_URL), {
        method,
        headers: { "content-type": "application/json", "x-internal-key": env.INTERNAL_API_KEY },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      text = await response.text();
    } catch (error) {
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay === undefined || attempt >= retries || (onlyIfNeverReached && !NEVER_REACHED.includes(causeCode(error)))) {
        throw new Error(BACKEND_GONE, { cause: error });
      }
      await sleep(delay);
      continue;
    }
    if (response.ok) return schema.parse(JSON.parse(text));
    let problem = { code: "UNKNOWN", message: `The backend replied ${response.status}` };
    try {
      problem = z.object({ code: z.string(), message: z.string() }).parse(JSON.parse(text));
    } catch { /* A proxy error page is not JSON. The default message is enough. */ }
    throw new BackendError(response.status, problem.code, problem.message);
  }
}

const done = z.unknown();

export const backend = {
  addStep: (runId: string, step: RunStep) => call("POST", `/runs/${runId}/steps`, done, step),
  updateRun: (runId: string, update: RunUpdate) => call("PATCH", `/runs/${runId}`, done, update),
  context: (runId: string) => call("GET", `/runs/${runId}/context`, z.object({
    costUsd: z.number(), remainingBudget: z.number(), campaignCount: z.number(),
    learnings: z.array(suggestionSchema), kit: z.object({ items: z.array(z.string()), cost: z.number() }),
  })),
  /** What our own database has for the goal. The backend divides and ranks, so no AI decides who is in. */
  known: (runId: string) => call("POST", `/runs/${runId}/known`, knownSchema),
  /** The best companies after everything was fetched. */
  pick: (runId: string) => call("POST", `/runs/${runId}/pick`, pickedSchema),
  /** All companies of a run, or only one of them. */
  leads: (runId: string, only?: string) => call("GET", `/runs/${runId}/leads${only ? `?only=${encodeURIComponent(only)}` : ""}`, z.array(leadSchema)),
  /** Asked before many questions, so it never waits and tries again: without lessons the AI still works. */
  lessons: () => call("GET", "/lessons", z.array(activeLessonSchema), undefined, { retries: 0 }),
  datasets: () => call("GET", "/datasets", z.array(datasetSchema)),
  /** A file is not JSON, so it does not go through `call`. */
  datasetFile: async (path: string): Promise<Buffer> => {
    const env = loadEnv();
    const response = await fetch(new URL(`/internal/dataset-files/${path}`, env.BACKEND_URL), {
      headers: { "x-internal-key": env.INTERNAL_API_KEY }, signal: AbortSignal.timeout(60_000),
    }).catch((error: unknown) => { throw new Error(BACKEND_GONE, { cause: error }); });
    if (!response.ok) throw new Error(response.status === 404 ? "The uploaded file was not found" : `The backend replied ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  },
  updateDataset: (id: string, update: { recipe?: SourceRecipe; status?: "draft" | "broken" }) =>
    call("PATCH", `/datasets/${id}`, done, update),
  saveLead: (lead: SaveLead) => call("POST", "/leads", z.object({
    businessId: z.string(),
    outcome: z.enum(["created", "merged", "partner", "possible_duplicate"]),
  }), lead),
  /** New details can show that the company is one we know. The answer is the company that has them now. */
  addDetails: (id: string, details: LeadDetails) => call("POST", `/leads/${id}/details`, z.object({ businessId: z.string() }), details),
  saveChecks: (id: string, checks: CheckInput[], googlePlaceId: string | null) =>
    call("POST", `/leads/${id}/checks`, done, { checks, googlePlaceId }),
  score: (id: string) => call("POST", `/leads/${id}/score`,
    z.object({ score: z.number().nullable(), verdict: z.string() })),
  saveCampaign: (runId: string, drafts: SegmentDraft[]) =>
    call("POST", "/campaigns", z.object({ ids: z.array(z.string()) }), { runId, drafts }, { onlyIfNeverReached: true }),
};
