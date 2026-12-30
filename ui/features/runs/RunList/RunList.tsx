"use client";
import { partialReason } from "@testabc/shared";
import Link from "next/link";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { when } from "@/lib/format/format";
import { useLoad } from "@/lib/useLoad/useLoad";
import { RunBadge } from "../RunBadge/RunBadge";

export function RunList() {
  const { data, error } = useLoad("runs", api.runs);
  return (
    <>
      <h2>Recent runs</h2>
      <ErrorText>{error}</ErrorText>
      {data?.length === 0 && <p className="muted">No runs yet.</p>}
      {data?.map((run) => (
        <div className="card" key={run.id}>
          <Link href={`/goals/${run.id}`}>{run.goal}</Link> <RunBadge run={run} />
          <div className="muted">{when(run.created_at)}{run.error && ` · ${partialReason(run.status === "completed" ? run.error : null) ?? run.error}`}</div>
        </div>
      ))}
    </>
  );
}
