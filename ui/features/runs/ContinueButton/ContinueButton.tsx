"use client";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";

/** The same name on every screen, so that a click on one of them also blocks the others. */
export const continueKey = (runId: string) => `run.continue:${runId}`;

/** Only for a run that failed. Does only what is not finished in it. `continuationText` says beside it what that is. */
export function ContinueButton({ runId, disabled = false, onStarted }: { runId: string; disabled?: boolean; onStarted: () => void }) {
  const { busy, error, run } = useAction(continueKey(runId));
  return (
    <>
      <button disabled={busy || disabled} onClick={() => void run(async () => { await api.continueRun(runId); onStarted(); })}>
        {busy ? "Starting…" : "Continue from failure"}
      </button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
