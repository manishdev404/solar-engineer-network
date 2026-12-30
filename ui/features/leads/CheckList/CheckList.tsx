import { Badge } from "@/components/Badge/Badge";
import { SourceLink } from "@/components/SourceLink/SourceLink";
import { label, when } from "@/lib/format/format";
import type { LeadDetail } from "@/lib/types/types";
import { HandCheck } from "../HandCheck/HandCheck";

type Check = LeadDetail["checks"][number];

function CheckCard({ leadId, check }: { leadId: string; check: Check }) {
  return (
    <div className="card">
      <strong>{label(check.check_name)}</strong> <Badge value={check.result} /> {check.checked_by === "human" && <strong>Checked by a person</strong>}
      <p className="quote">{check.detail}</p>
      {check.source_url && <SourceLink url={check.source_url} />}
      <div className="muted">{when(check.checked_at)}</div>
      {check.checked_by === "ai" && <HandCheck businessId={leadId} outputType="check" aiOutput={`${check.check_name}: ${check.result}. ${check.detail}`} />}
    </div>
  );
}

/** The newest check of each kind. Every new scoring adds five more, so the older ones are folded away. */
export function CheckList({ leadId, checks }: { leadId: string; checks: Check[] }) {
  const isNewest = (check: Check) => checks.find((one) => one.check_name === check.check_name && one.checked_by === check.checked_by) === check;
  const older = checks.filter((check) => !isNewest(check));
  return (
    <>
      <h2>Checks</h2>
      <p className="muted">Correct or wrong says if the AI was right. It is saved at once and does not change the score. "Unknown" is right when there really was no proof.</p>
      {checks.length === 0 && <p className="muted">Not checked yet.</p>}
      <div className="columns">{checks.filter(isNewest).map((check) => <CheckCard key={check.id} leadId={leadId} check={check} />)}</div>
      {older.length > 0 && <details><summary>{older.length} older checks</summary><div className="columns">{older.map((check) => <CheckCard key={check.id} leadId={leadId} check={check} />)}</div></details>}
    </>
  );
}
