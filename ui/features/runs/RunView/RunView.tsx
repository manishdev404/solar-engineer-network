"use client";
import { continuationText } from "@testabc/shared";
import { useParams } from "next/navigation";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { Loading } from "@/components/Loading/Loading";
import { UseCurrentButton } from "@/features/goals/UseCurrentButton/UseCurrentButton";
import { GoalResult } from "@/features/goals/GoalResult/GoalResult";
import { ContinueButton } from "../ContinueButton/ContinueButton";
import { NoNews } from "../NoNews/NoNews";
import { PartialNote } from "../PartialNote/PartialNote";
import { RunBadge } from "../RunBadge/RunBadge";
import { RunLog } from "../RunLog/RunLog";
import { RunResults } from "../RunResults/RunResults";
import { useRunPolling } from "../useRunPolling/useRunPolling";

const JOB_KEYS = ["datasetId", "completeLeads", "mapPlaces"];

export function RunView() {
  const { id } = useParams<{ id: string }>();
  const { detail, steps, error, restart } = useRunPolling(id);
  if (!detail) return <Loading error={error} />;
  const { run, totals, continuation, failures } = detail;
  // A list or a map has its own job in the plan. Everything else is a goal that a person typed.
  const isGoal = !run.plan || !JOB_KEYS.some((key) => key in run.plan!);
  return (
    <>
      <h1>{run.goal}</h1>
      <p><RunBadge run={run} failures={failures} /> AI cost ${totals.costUsd.toFixed(4)} · {totals.tokensIn + totals.tokensOut} tokens</p>
      <NoNews run={run} />
      <ErrorText>{error ?? (continuation || run.status === "completed" ? null : run.error)}</ErrorText>
      {run.status === "completed" && <PartialNote failures={failures} error={run.error} href={`/failures?runId=${id}`} />}
      {continuation && <div className="card"><p>{continuationText(continuation)}</p><ContinueButton runId={id} onStarted={restart} />{isGoal && run.plan && <UseCurrentButton runId={id} onDone={restart} />}</div>}
      {isGoal ? <GoalResult detail={detail} steps={steps} restart={restart} /> : <RunResults detail={detail} />}
      <RunLog runId={id} steps={steps} />
    </>
  );
}
