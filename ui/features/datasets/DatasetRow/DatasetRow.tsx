"use client";
import { continuationText, sourcesOf } from "@testabc/shared";
import Link from "next/link";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { SourceLink } from "@/components/SourceLink/SourceLink";
import { api } from "@/lib/api/api";
import { day } from "@/lib/format/format";
import type { DatasetRow as Row } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";
import { useOpenPage } from "@/lib/useOpenPage/useOpenPage";
import { ContinueButton, continueKey } from "@/features/runs/ContinueButton/ContinueButton";
import { PartialNote } from "@/features/runs/PartialNote/PartialNote";
import { RunBadge } from "@/features/runs/RunBadge/RunBadge";
import { isRunning } from "@/features/runs/isRunning/isRunning";
import { RunDataset } from "../RunDataset/RunDataset";
import { RunProgress } from "../RunProgress/RunProgress";
import { TestDataset } from "../TestDataset/TestDataset";

const COLUMNS = 9;

/** One list and what came out of it. "More" shows the live progress of a running list, and otherwise the rarely used parts. */
export function DatasetRow({ dataset, reload }: { dataset: Row; reload: () => Promise<void> }) {
  const { id, numbers, last_run: last } = dataset;
  const openPage = useOpenPage();
  const [open, setOpen] = useKept(`open:dataset:${id}`, false);
  const { busy, error, run } = useAction(`dataset.run:${id}`);
  const sum = (field: "entries" | "companies" | "failures") => numbers.reduce((total, one) => total + one[field], 0);
  const failures = sum("failures");
  // During a run a company without all its details is only waiting for its turn.
  const working = isRunning(last?.status);
  const continuing = useAction(continueKey(last?.id ?? "")).busy;
  return (
    <>
      <tr>
        <td className="wide"><strong>{dataset.name}</strong>{dataset.is_official && <> <span className="badge">official</span></>}
          {sourcesOf(dataset).map(({ url }) => <div key={url} className="muted"><SourceLink url={url} /></div>)}</td>
        <td>{dataset.department ?? "–"}</td>
        <td className={dataset.state ? "line" : undefined}>{dataset.state ?? "All India, or not known"}</td>
        <td>{numbers.length === 0 ? "–" : numbers.map((one) => `${one.state ?? "not known"} ${one.entries}`).join(" · ")}</td>
        <td>{sum("entries")}</td>
        <td><Link href={`/leads?datasetId=${id}`}>{sum("companies") - failures} leads</Link></td>
        <td>{failures > 0 ? <Link href={`/failures?datasetId=${id}`}>{failures}{working && " still looking"}</Link> : "0"}</td>
        <td className="line">{last ? <><Link href={`/runs/${last.id}`}>{day(last.created_at)}</Link> <RunBadge run={last} failures={failures} /></> : "never"}
          {dataset.status === "broken" && <div className="muted">the page has changed</div>}</td>
        <td className="line">
          <button className="primary" disabled={busy || working || continuing} title={working ? "Wait until this run has ended" : undefined} onClick={() => void run(async () => openPage(`/runs/${(await api.runDataset(id, null)).runId}`))}>
            {busy ? "Starting…" : working ? "Extracting…" : last ? "Extract again" : "Extract"}</button>{" "}
          {last?.continuation && <><ContinueButton runId={last.id} disabled={busy} onStarted={() => openPage(`/runs/${last.id}`)} />{" "}</>}
          <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Less" : "More"}</button>
          <ErrorText>{error}</ErrorText>
        </td>
      </tr>
      {last && !working && (
        <tr><td colSpan={COLUMNS}>
          {last.status === "completed" && <PartialNote failures={failures} error={last.error} href={`/failures?datasetId=${id}`} />}
          {last.continuation && <p>{continuationText(last.continuation)}</p>}
          {sum("companies") > failures && <p><Link href={`/goals?datasetId=${id}`}>Create a campaign from this list</Link></p>}
          <p className="muted">Extract again reads everything again and uses AI credit again.</p>
        </td></tr>
      )}
      {open && (
        <tr><td colSpan={COLUMNS}>
          {working && last ? <RunProgress runId={last.id} /> : <>
          <h2>Extract only one place</h2><RunDataset dataset={dataset} />
          <h2>Try another prompt on a few records {dataset.status === "ready" ? <span className="badge ok">checked by a person</span> : <span className="badge incomplete">goals use it only after you mark the records as correct</span>}</h2>
          <TestDataset dataset={dataset} reload={reload} />
          {dataset.recipe && <details><summary>How the data is read</summary><pre className="quote">{JSON.stringify(dataset.recipe, null, 2)}</pre></details>}
          </>}
        </td></tr>
      )}
    </>
  );
}
