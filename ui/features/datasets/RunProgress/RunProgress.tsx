"use client";
import Link from "next/link";
import { Badge } from "@/components/Badge/Badge";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { Loading } from "@/components/Loading/Loading";
import { NoNews } from "@/features/runs/NoNews/NoNews";
import { runStage, STAGES, type StageState } from "@/features/runs/runStage/runStage";
import { useRunPolling } from "@/features/runs/useRunPolling/useRunPolling";
import styles from "./RunProgress.module.css";

const WORDS: Record<StageState, string> = { done: "done", now: "working on it now", waiting: "waiting" };
const time = (value: string) => new Date(value).toLocaleTimeString("en-IN");

/** What a running list is doing at this moment, and the companies it has saved so far. */
export function RunProgress({ runId }: { runId: string }) {
  const { detail, steps, error } = useRunPolling(runId);
  if (!detail) return <Loading error={error} />;
  const { states, now, latest } = runStage(steps);
  const { leads } = detail;
  return (
    <>
      <ol className={styles.stages} aria-label="Stages">
        {STAGES.map((stage, i) => {
          const state = states[i] ?? "waiting";
          return (
            <li key={stage} className={state === "waiting" ? undefined : styles[state]} aria-current={state === "now" ? "step" : undefined}>
              {i + 1}. {stage}<small>{WORDS[state]}</small>
            </li>
          );
        })}
      </ol>
      <p role="status"><strong>Now:</strong> {now?.summary ?? "Starting…"}</p>
      <NoNews run={detail.run} />
      <ErrorText>{error}</ErrorText>
      <div className={styles.columns}>
        <div>
          <h2>Companies saved so far ({leads.length})</h2>
          {leads.length === 0 ? <p className="muted">They appear here as soon as the whole list has been read.</p> : (
            <div className={styles.list}><table>
              <thead><tr><th>Company</th><th>District</th><th>Result</th></tr></thead>
              <tbody>{leads.map((lead) => (
                <tr key={lead.id}>
                  <td><Link href={`/leads/${lead.id}`}>{lead.name}</Link></td><td>{lead.district ?? "–"}</td>
                  <td>{lead.latest_verdict ? <Badge value={lead.latest_verdict} /> : <span className="muted">not checked yet</span>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </div>
        <div>
          <h2>What it did last</h2>
          <ul className={styles.activity}>{latest.map((step) => <li key={step.id}><span className="muted">{time(step.created_at)}</span> {step.summary}</li>)}</ul>
          <p><Link href={`/runs/${runId}`}>Open the full log</Link></p>
        </div>
      </div>
    </>
  );
}
