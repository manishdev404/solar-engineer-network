import { rupees } from "@/lib/format/format";
import type { Offer } from "@/lib/types/types";
import type { JoinText } from "../joinText/joinText";

/** The offer of the campaign. The kit is shown by what is in it. */
export function OfferCard({ offer: { gifts, extras }, text }: { offer: Offer; text: JoinText }) {
  return (
    <div className="card">
      <h2>{text.offer}</h2>
      <ul>
        {gifts.length > 0 && <li>{text.rewards.joining_kit}: {gifts.join(", ")}</li>}
        {extras.map(({ kind, amount }) => <li key={kind}>{text.rewards[kind]}{amount > 0 && `: ${rupees(amount)}`}</li>)}
      </ul>
    </div>
  );
}
