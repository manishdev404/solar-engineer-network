import Link from "next/link";
import { SourceLink } from "@/components/SourceLink/SourceLink";
import type { Firm } from "../findFirms/findFirms";

/** The same place of the map is saved already, so there is nothing to save again. */
export const isSaved = (firm: Firm) => firm.known?.by === "map";

function Status({ known }: Pick<Firm, "known">) {
  if (!known) return <span className="badge ok">New</span>;
  const link = <Link href={`/leads/${known.id}`}>{known.name}</Link>;
  return known.by === "map" ? <><span className="badge">Already ours</span><div>{link}</div></>
    : <><span className="badge incomplete">Same {known.by}</span><div>as {link}</div></>;
}

export function FirmTable({ firms, all, isTicked, onTick }: {
  firms: Firm[];
  /** The companies of every page, for "choose all". */
  all: Firm[]; isTicked: (firm: Firm) => boolean; onTick: (firms: Firm[], ticked: boolean) => void;
}) {
  if (firms.length === 0) return <p className="muted">No company fits these filters.</p>;
  const open = all.filter((firm) => !isSaved(firm));
  const gap = <span className="muted">missing</span>;
  return (
    <div className="scroll"><table>
      <thead><tr>
        <th><input type="checkbox" aria-label="Choose all" title="Choose all, on every page" disabled={open.length === 0} checked={open.length > 0 && open.every(isTicked)}
          onChange={(e) => onTick(open, e.target.checked)} /></th>
        <th>Company</th><th>Status</th><th>Phone and email</th><th>Website</th><th>Address</th><th>District, PIN</th><th>Map</th>
      </tr></thead>
      <tbody>{firms.map((firm) => (
        <tr key={firm.placeId}>
          <td><input type="checkbox" aria-label={`Choose ${firm.business.name}`} disabled={isSaved(firm)} checked={isTicked(firm)}
            onChange={(e) => onTick([firm], e.target.checked)} /></td>
          <td className="wide">{firm.business.name}</td>
          <td><Status known={firm.known} /></td>
          <td>{firm.business.phone ?? gap}<div>{firm.business.email ?? gap}</div></td>
          <td>{firm.business.website ? <SourceLink url={firm.business.website} /> : "–"}</td>
          <td className="wide">{firm.business.address ?? gap}</td>
          <td>{firm.business.district ?? gap}<div>{firm.business.pincode ?? gap}</div></td>
          <td className="line"><SourceLink url={firm.business.sourceUrl}>Open</SourceLink></td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}
