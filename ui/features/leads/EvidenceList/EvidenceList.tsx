import { SourceLink } from "@/components/SourceLink/SourceLink";
import { when } from "@/lib/format/format";
import type { LeadDetail } from "@/lib/types/types";
import { HandCheck } from "../HandCheck/HandCheck";
import { sourceName } from "../sourceName/sourceName";

export function EvidenceList({ leadId, sources, website }: { leadId: string; sources: LeadDetail["sources"]; website: string | null }) {
  return (
    <>
      <h2>Sources and evidence ({sources.length})</h2>
      <div className="columns">
        {sources.map((source) => (
          <div className="card" key={source.id}>
            <strong>{sourceName(source, website)}</strong>{source.data_sources?.is_official && <> <span className="badge ok">official list</span></>}
            <div className="muted">Read {when(source.fetched_at)}</div>
            <p className="quote">{source.evidence_text}</p>
            <p><SourceLink url={source.source_url} /></p>
            <HandCheck businessId={leadId} outputType="extraction" aiOutput={JSON.stringify(source.extracted)} />
          </div>
        ))}
      </div>
    </>
  );
}
