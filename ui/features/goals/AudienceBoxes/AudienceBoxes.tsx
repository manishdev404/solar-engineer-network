"use client";
import { type Audience, AUDIENCE_LABELS, pageOf } from "@testabc/shared";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/Badge/Badge";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { Pages } from "@/components/Pages/Pages";
import { TrustMeter } from "@/components/TrustMeter/TrustMeter";
import type { BehindNumbers } from "@/lib/types/types";
import { useLoad } from "@/lib/useLoad/useLoad";
import { usePages } from "@/lib/usePages/usePages";
import { AudienceNumbers, type Box } from "../AudienceNumbers/AudienceNumbers";

interface Source { name: string; load: () => Promise<BehindNumbers> }

function Companies({ box, chosenLabel, name, load }: Source & { box: Box; chosenLabel: string }) {
  const { data, error } = useLoad(`goal.behind:${name}`, load);
  const pages = usePages("goal.behind", `${name}:${box}`);
  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p className="muted">Loading…</p>;
  const shown = pageOf(data.companies.filter(({ group }) => box === "total" || group === box), pages);
  const label = (group: Exclude<Box, "total">) => (group === "chosen" ? chosenLabel : AUDIENCE_LABELS[group]);
  return (
    <>
      <h2>{box === "total" ? "Companies in all" : label(box)}</h2>
      {data.countedNow && <p className="muted">This goal kept only the numbers. The companies below are sorted as they are today, so they can differ from the numbers above.</p>}
      {shown.total === 0 ? <p className="muted">No company is in this group.</p> : (
        <Pages pages={pages} page={shown.page} total={shown.total}><div className="scroll"><table>
          <thead><tr><th>Company</th><th>Place</th><th>Trust score</th><th>Verdict</th><th>Group</th></tr></thead>
          <tbody>{shown.rows.map((one) => (
            <tr key={one.id}>
              <td><Link href={`/leads/${one.id}`}>{one.name}</Link></td><td>{[one.district, one.state].filter(Boolean).join(", ") || "–"}</td>
              <td><TrustMeter score={one.trust_score} /></td><td><Badge value={one.latest_verdict} /></td>
              <td>{label(one.group)}{one.why && <div className="muted">{one.why}</div>}</td>
            </tr>
          ))}</tbody>
        </table></div></Pages>
      )}
    </>
  );
}

/** The numbers of a group. A click shows the companies behind one, and a second click hides them. */
export function AudienceBoxes({ audience, chosenLabel, ...source }: Source & { audience: Audience; chosenLabel: string }) {
  const [box, setBox] = useState<Box | null>(null);
  return (
    <>
      <AudienceNumbers audience={audience} chosenLabel={chosenLabel} open={box} onOpen={(one) => setBox(one === box ? null : one)} />
      {box && <Companies box={box} chosenLabel={chosenLabel} {...source} />}
    </>
  );
}
