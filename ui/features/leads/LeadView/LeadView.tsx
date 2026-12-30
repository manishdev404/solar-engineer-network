"use client";
import { useParams } from "next/navigation";
import { KeptDetails } from "@/components/KeptDetails/KeptDetails";
import { Loading } from "@/components/Loading/Loading";
import { api } from "@/lib/api/api";
import { useLoad } from "@/lib/useLoad/useLoad";
import { CheckForm } from "../CheckForm/CheckForm";
import { CheckList } from "../CheckList/CheckList";
import { CompanyFacts } from "../CompanyFacts/CompanyFacts";
import { CompanyHeader } from "../CompanyHeader/CompanyHeader";
import { CompanyNumbers } from "../CompanyNumbers/CompanyNumbers";
import { ContractTable } from "../ContractTable/ContractTable";
import { DuplicateList } from "../DuplicateList/DuplicateList";
import { EmailPanel } from "../EmailPanel/EmailPanel";
import { EvidenceList } from "../EvidenceList/EvidenceList";
import { HandCheckCount, HandChecks } from "../HandChecks/HandChecks";
import { MapCard } from "../MapCard/MapCard";
import { ProfilePanel } from "../ProfilePanel/ProfilePanel";
import { RatingCard } from "../RatingCard/RatingCard";
import { StageActions } from "../StageActions/StageActions";
import { TrustPanel } from "../TrustPanel/TrustPanel";
import styles from "./LeadView.module.css";

/** The dashboard of one company: its numbers, details and contracts, then the conversation, and the proof for all of it at the end. */
export function LeadView() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useLoad(`lead:${id}`, () => api.lead(id));
  if (!data) return <Loading error={error} />;
  const { lead, sources, checks, scores, duplicates, contracts } = data;
  if (lead.is_test) {
    return <><CompanyHeader lead={lead} /><div className={styles.half}><CompanyFacts detail={data} reload={reload} /><StageActions lead={lead} reload={reload} /></div>{lead.metadata && <ProfilePanel metadata={lead.metadata} />}<EmailPanel lead={lead} reload={reload} /></>;
  }
  return (
    <HandChecks>
      <CompanyHeader lead={lead} />
      <CompanyNumbers detail={data} />
      <DuplicateList leadId={lead.id} duplicates={duplicates} reload={reload} />
      <div className={styles.columns}>
        <div><StageActions lead={lead} reload={reload} /><CompanyFacts detail={data} reload={reload} /></div>
        <div><ProfilePanel metadata={lead.metadata} /><ContractTable lead={lead} contracts={contracts} /></div>
        <div><TrustPanel latest={scores[0]} /><RatingCard leadId={lead.id} /><MapCard sources={sources} /></div>
      </div>
      <EmailPanel lead={lead} reload={reload} />
      <KeptDetails name={`proof:${lead.id}`} className={`card ${styles.proof}`}
        title={<strong>Proof: {sources.length} sources and {checks.length} checks</strong>}>
        <HandCheckCount />
        <EvidenceList leadId={lead.id} sources={sources} website={lead.website} />
        <CheckList leadId={lead.id} checks={checks} />
        <CheckForm lead={lead} sources={sources} onSaved={reload} />
      </KeptDetails>
    </HandChecks>
  );
}
