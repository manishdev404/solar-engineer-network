import { when } from "@/lib/format/format";
import type { LearningRound } from "@/lib/types/types";

/** What the AI looked at each time, and what came out of it. */
export function RoundList({ rounds }: { rounds: LearningRound[] }) {
  return (
    <>
      <h2>Learning rounds</h2>
      {rounds.length === 0 && <p className="muted">None yet.</p>}
      {rounds.map(({ id, summary, input, added, retired, refused, created_at }) => (
        <div className="card" key={id}>
          <strong>{when(created_at)}</strong> <span className="muted">{added} new · {retired} retired · {refused.length} refused</span>
          <div>{summary}</div>
          <details><summary>What it was based on</summary>
            <p>Campaigns with results: {input.campaigns.length} · Kinds of failures: {input.failures.length} · Corrections by a person: {input.corrections.length}</p>
            {input.failures.map((failure) => <p className="muted" key={`${failure.step} ${failure.problem}`}>{failure.count} × {failure.step}: {failure.problem}</p>)}
            {refused.map((one) => <p className="muted" key={one.instruction}>Refused, because {one.reason}: {one.instruction}</p>)}
          </details>
        </div>
      ))}
    </>
  );
}
