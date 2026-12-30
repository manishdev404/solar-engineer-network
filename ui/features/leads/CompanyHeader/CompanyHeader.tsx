import Link from "next/link";
import { day } from "@/lib/format/format";
import type { LeadDetail } from "@/lib/types/types";
import { ResponseBadge } from "../ResponseBadge/ResponseBadge";
import { StageBadge } from "../StageBadge/StageBadge";
import styles from "./CompanyHeader.module.css";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Who this company is and where it stands with us, before any detail. */
export function CompanyHeader({ lead }: { lead: LeadDetail["lead"] }) {
  const failed = lead.stage === "incomplete" || lead.stage === "data_extracted";
  return (
    <>
      <Link href={failed ? "/failures" : "/leads"}>← {failed ? "Failure list" : "All leads"}</Link>
      <header className={styles.header}>
        <h1>{lead.name}</h1>
        {lead.is_test && <span className="badge test">TEST</span>}
        <StageBadge stage={lead.stage} /><ResponseBadge lead={lead} />
        {lead.new_contracts > 0 && <span className="badge ok">{plural(lead.new_contracts, "new contract")}</span>}
        <span className="muted">{lead.kind === "unknown" ? "Company" : lead.kind.replace(/^./, (letter) => letter.toUpperCase())} in {[lead.district, lead.state].filter(Boolean).join(", ") || "a place that is not known"}</span>
      </header>
      {lead.stage === "closed_success" && lead.new_contracts > 0 && (
        <p className="error">Already our partner{lead.closed_at && ` since ${day(lead.closed_at)}`}. It got {plural(lead.new_contracts, "new contract")} since then, so there is no new lead to work on.</p>
      )}
    </>
  );
}
