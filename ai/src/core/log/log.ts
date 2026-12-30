import type { RunStep } from "@testabc/shared";
import { backend } from "../backendClient/backendClient";

export type Log = (status: RunStep["status"], summary: string, extra?: Partial<RunStep>) => Promise<void>;

/** Work outside a run, such as learning a source, has no run to log to. */
export function logger(runId: string | null, node: string): Log {
  return async (status, summary, extra = {}) => {
    const step: RunStep = {
      node, status, summary, tool: null, detail: {}, model: null,
      tokensIn: 0, tokensOut: 0, costUsd: 0, durationMs: null, ...extra,
    };
    if (runId) await backend.addStep(runId, step);
    else console.log(`[${node}] ${status}: ${summary}`, step.costUsd ? `$${step.costUsd}` : "");
  };
}
