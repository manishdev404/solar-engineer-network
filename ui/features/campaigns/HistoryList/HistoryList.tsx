import { label, when } from "@/lib/format/format";
import type { SegmentDetail } from "@/lib/types/types";

export function HistoryList({ history }: { history: SegmentDetail["history"] }) {
  return (
    <>
      <h2>History</h2>
      {history.map((item) => (
        <div className="card" key={item.id}>
          <strong>{label(item.action)}</strong> <span className="muted">by {item.actor} · {when(item.created_at)}</span>
          <details><summary>Before and after</summary><pre className="quote">{JSON.stringify(item.detail, null, 2)}</pre></details>
        </div>
      ))}
    </>
  );
}
