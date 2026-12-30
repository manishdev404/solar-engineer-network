import Link from "next/link";
import type { RunDetail } from "@/lib/types/types";
import { LeadNames } from "../LeadNames/LeadNames";

export function RunResults({ detail }: { detail: RunDetail }) {
  const { run, leads } = detail;
  const datasetId = run.plan?.datasetId;
  return (
    <>
      {leads.length > 0 && (
        <>
          <h2>{leads.length} companies found</h2>
          <p><Link href={`/leads?runId=${run.id}`}>Those on the Leads page</Link> · <Link href={`/failures?runId=${run.id}`}>Those on the Failure list</Link>
            {run.status === "completed" && <> · <Link href={typeof datasetId === "string" ? `/goals?datasetId=${datasetId}` : `/goals?runId=${run.id}`}>Create a campaign from these</Link></>}</p>
          <LeadNames leads={leads} />
        </>
      )}
    </>
  );
}
