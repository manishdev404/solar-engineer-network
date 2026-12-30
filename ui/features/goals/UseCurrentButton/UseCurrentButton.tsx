"use client";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { continueKey } from "@/features/runs/ContinueButton/ContinueButton";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";

/** Beside "Continue from failure": the failure is ignored, and the goal goes on with the companies that we have. */
export function UseCurrentButton({ runId, onDone }: { runId: string; onDone: () => void }) {
  const { busy, error, run } = useAction(`goal.useCurrent:${runId}`);
  const other = useAction(continueKey(runId));
  return (
    <>
      {" "}
      <button className="primary" disabled={busy || other.busy} onClick={() => void run(async () => { await api.useCurrentData(runId); onDone(); })}>
        {busy ? "Saving…" : "Continue with the current data"}
      </button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
