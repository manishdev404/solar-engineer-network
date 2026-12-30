"use client";
import Link from "next/link";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import type { SegmentDetail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";
import { useLoad } from "@/lib/useLoad/useLoad";

/** Puts a test entry in the segment. It gets the message that was approved, so this also works after approval. */
export function AddTester({ detail: { campaign, members }, refresh }: { detail: SegmentDetail; refresh: () => Promise<void> }) {
  const { data, error } = useLoad("testers", api.testers);
  const [chosen, setChosen, clear] = useKept(`segment.tester:${campaign.id}`, "");
  const action = useAction(`segment.tester:${campaign.id}`);
  const free = data?.filter((one) => !one.opted_out_at && !members.some(({ business }) => business.id === one.id)) ?? [];
  return (
    <>
      <div className="row">
        <label>Test entry
          <select value={chosen} onChange={(e) => setChosen(e.target.value)}>
            <option value="">Choose…</option>{free.map(({ id, name, email }) => <option key={id} value={id}>{name} ({email})</option>)}
          </select>
        </label>
        <button disabled={action.busy || !free.some(({ id }) => id === chosen)} onClick={() => void action.run(async () => { await api.addToCampaign(campaign.id, chosen); clear(); await refresh(); })}>Add</button>
        <Link className="hint" href="/testers">New test entry</Link>
      </div>
      <ErrorText>{action.error ?? error}</ErrorText>
    </>
  );
}
