"use client";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import type { LeadDetail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useOpenPage } from "@/lib/useOpenPage/useOpenPage";
import { BusinessFields } from "../BusinessFields/BusinessFields";
import { HandCheck } from "../HandCheck/HandCheck";

export function DuplicateList({ leadId, duplicates, reload }: {
  leadId: string; duplicates: LeadDetail["duplicates"]; reload: () => Promise<void>;
}) {
  const openPage = useOpenPage();
  const { busy, error, run } = useAction();
  const answer = (id: string, choice: "merge" | "different") => void run(async () => {
    await api.answerDuplicate(id, choice);
    // The older record is kept, so this one may be the record that was merged away.
    if (choice === "merge") openPage("/leads");
    else await reload();
  });
  return (
    <>
      {duplicates.length > 0 && <h2>Possible duplicates</h2>}
      {duplicates.map((pair) => (
        <div className="card" key={pair.id}>
          <p>{pair.reason}{pair.similarity !== null && ` · name similarity ${Math.round(pair.similarity * 100)}%`}</p>
          <div className="columns"><BusinessFields business={pair.a} /><BusinessFields business={pair.b} /></div>
          <div className="row">
            <button disabled={busy} onClick={() => answer(pair.id, "merge")}>Merge</button>
            <button disabled={busy} onClick={() => answer(pair.id, "different")}>Different</button>
            <HandCheck businessId={leadId} outputType="duplicate" aiOutput={`${pair.reason}: ${pair.a.name} / ${pair.b.name}`} />
          </div>
        </div>
      ))}
      <ErrorText>{error}</ErrorText>
    </>
  );
}
