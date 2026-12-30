"use client";
import { pageOf } from "@testabc/shared";
import { Badge } from "@/components/Badge/Badge";
import { Pages } from "@/components/Pages/Pages";
import { when } from "@/lib/format/format";
import type { Step } from "@/lib/types/types";
import { usePages } from "@/lib/usePages/usePages";

/** The newest first, so that the first page always shows what happens now. */
export function RunLog({ runId, steps }: { runId: string; steps: Step[] }) {
  const pages = usePages("runLog", runId);
  const shown = pageOf([...steps].reverse(), pages);
  return (
    <>
      <h2>Live log</h2>
      <Pages pages={pages} page={shown.page} total={shown.total}><div className="scroll"><table>
        <thead><tr><th>Step</th><th>Status</th><th>What happened</th><th>Time</th><th>Cost</th></tr></thead>
        <tbody>{shown.rows.map((step) => (
          <tr key={step.id}>
            <td className="line">{step.node}</td><td><Badge value={step.status} /></td>
            <td>{step.summary}
              {Object.keys(step.detail).length > 0 && <details><summary>Detail</summary><pre className="quote">{JSON.stringify(step.detail, null, 2)}</pre></details>}
            </td>
            <td>{when(step.created_at)}{step.duration_ms !== null && <div className="muted">{(step.duration_ms / 1000).toFixed(1)} s</div>}</td>
            <td>{Number(step.cost_usd) > 0 ? `$${Number(step.cost_usd).toFixed(4)}` : ""}</td>
          </tr>
        ))}</tbody>
      </table></div></Pages>
    </>
  );
}
