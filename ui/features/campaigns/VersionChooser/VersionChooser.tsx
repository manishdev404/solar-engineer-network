"use client";
import { MAX_VERSIONS } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import type { SegmentDetail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { VersionCard } from "../VersionCard/VersionCard";

/** The base emails of a segment. A person chooses one for all its companies, and only then the other texts are written. */
export function VersionChooser({ detail: { campaign, versions }, refresh }: { detail: SegmentDetail; refresh: () => Promise<void> }) {
  const { busy, error, run } = useAction(`segment.choose:${campaign.id}`);
  // Also after a problem: the choice is saved before the other texts are written.
  const write = (work: () => Promise<unknown>) => void run(async () => { try { await work(); } finally { await refresh(); } });
  const chosen = versions.find((one) => one.id === campaign.version_id);
  const isFull = versions.length >= MAX_VERSIONS;
  return (
    <>
      <p className="muted">Every company gets the same email. The program adds its name, its private link and the footer. The follow-up comes later, from what each company answers.</p>
      {busy && <div className="card" role="status"><strong>Translating the email…</strong> This can take a minute. You can leave this page.</div>}
      {!busy && chosen && (
        <div className="card">
          <p><strong>Version {chosen.number} is chosen, but it is not translated yet.</strong></p>
          <div className="row"><button className="primary" onClick={() => write(() => api.writeRest(campaign.id))}>Translate it now</button>
            <button onClick={() => write(() => api.unchooseVersion(campaign.id))}>Choose another one</button></div>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      {isFull && <p className="muted">This segment has {MAX_VERSIONS} versions, which is the most. Use one of them.</p>}
      <div className="columns">{versions.map((version) => (
        <VersionCard key={version.id} segmentId={campaign.id} version={version} isChosen={version.id === campaign.version_id} isFull={isFull} choosing={busy}
          onChoose={() => write(() => api.chooseVersion(campaign.id, version.id))} refresh={refresh} />
      ))}</div>
    </>
  );
}
