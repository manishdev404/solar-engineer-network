import { when } from "@/lib/format/format";
import type { SegmentDetail } from "@/lib/types/types";
import { VersionText } from "../VersionCard/VersionText";

/** Every email that was written for the segment, and the one that was chosen. */
export function ChosenStep({ detail: { campaign, versions, history } }: { detail: SegmentDetail }) {
  const chosen = versions.find((one) => one.id === campaign.version_id);
  // The newest entry comes first.
  const choice = history.find(({ action }) => action === "choose_version");
  return (
    <>
      <p>{versions.length} {versions.length === 1 ? "email was" : "emails were"} written. {chosen ? <><strong>Version {chosen.number}</strong> was chosen{choice && ` on ${when(choice.created_at)}`}.</> : "The chosen one is not known."}</p>
      <div className="columns">{versions.map((version) => <VersionText key={version.id} version={version} isChosen={version === chosen} />)}</div>
    </>
  );
}
