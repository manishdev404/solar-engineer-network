import type { RunDetail } from "@/lib/types/types";
import { isRunning } from "../isRunning/isRunning";

const MINUTE_MS = 60_000;
const QUIET_MINUTES = 2;

/** Says so when a run has been silent for a while, because its log then looks as if it still works. */
export function NoNews({ run }: { run: RunDetail["run"] }) {
  const minutes = Math.floor((Date.now() - Date.parse(run.heartbeat_at ?? run.created_at)) / MINUTE_MS);
  if (!isRunning(run.status) || minutes < QUIET_MINUTES) return null;
  return (
    <p role="alert">
      No news for {minutes} minutes. A big step can take a while. If the server was stopped, this continues by itself when the server runs again.
    </p>
  );
}
