import type { CampaignMetrics } from "@testabc/shared";

export function ResultsTable({ metrics }: { metrics: CampaignMetrics }) {
  return (
    <>
      <h2>Results (testers only)</h2>
      <div className="scroll"><table>
        <thead><tr><th /><th>Sent</th><th>Opened</th><th>Joined</th><th>Ignored</th><th>Opted out</th></tr></thead>
        <tbody>{[["All", metrics.total] as const, ...Object.entries(metrics.byLanguage)].map(([name, row]) => row && (
          <tr key={name}><td>{name}</td><td>{row.sent}</td><td>{row.opened}</td><td>{row.joined}</td><td>{row.ignored}</td><td>{row.optedOut}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
