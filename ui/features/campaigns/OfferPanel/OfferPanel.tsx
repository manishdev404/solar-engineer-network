"use client";
import type { Extra } from "@testabc/shared";
import { rupees } from "@/lib/format/format";
import type { SegmentDetail } from "@/lib/types/types";

const KINDS: Extra["kind"][] = ["training", "faster_payment", "referral_bonus"];
const LIMIT = 1000;
const NAMES: Record<Extra["kind"], string> = { training: "Training", faster_payment: "Faster payment", referral_bonus: "Bonus for each referral" };

/** The totals here are only a preview. The database calculates and checks the real ones. */
export function OfferPanel({ detail: { campaign, members, remaining, kitItems }, extras: edited, locked, onEdit }: {
  detail: SegmentDetail; extras: Extra[] | undefined; locked: boolean; onEdit: (extras: Extra[]) => void;
}) {
  const kit = campaign.rewards.find(({ kind }) => kind === "joining_kit");
  const extras = edited ?? campaign.rewards.flatMap(({ kind, amount }) => (kind === "joining_kit" ? [] : [{ kind, amount }]));
  const free = KINDS.filter((kind) => !extras.some((one) => one.kind === kind));
  const perEngineer = (kit?.amount ?? 0) + extras.reduce((sum, { amount }) => sum + amount, 0);
  const engineers = locked ? campaign.engineer_count : members.filter(({ business }) => !business.is_test).length;
  const total = perEngineer * engineers;
  const edit = (index: number, change: Partial<Extra>) => onEdit(extras.map((one, i) => (i === index ? { ...one, ...change } : one)));
  return (
      <div className="card">
        {kit && <p><strong>Joining kit:</strong> {kitItems.join(", ")}. The same for everyone, and no message says what it costs.</p>}
        {locked && extras.map(({ kind, amount }) => <p key={kind}><strong>{NAMES[kind]}</strong>{amount > 0 && `: ${rupees(amount)}`}</p>)}
        {!locked && extras.map((extra, index) => (
          <div className="row" key={extra.kind}>
            <label>Extra
              <select value={extra.kind} onChange={(e) => edit(index, { kind: KINDS.find((kind) => kind === e.target.value) ?? extra.kind })}>
                {KINDS.filter((kind) => kind === extra.kind || free.includes(kind)).map((kind) => <option key={kind} value={kind}>{NAMES[kind]}</option>)}
              </select>
            </label>
            <label>Amount (Rs)<input type="number" min={0} step={1} value={extra.amount} onChange={(e) => edit(index, { amount: Number(e.target.value) })} /></label>
            <button onClick={() => onEdit(extras.filter((_, i) => i !== index))}>Remove</button>
          </div>
        ))}
        {!locked && free[0] && <button onClick={() => onEdit([...extras, { kind: free[0]!, amount: 0 }])}>Add an extra</button>}
        <p>
          <span className={perEngineer > LIMIT ? "error" : ""}>{rupees(perEngineer)} per engineer (limit {rupees(LIMIT)})</span>{" × "}{engineers}{" = "}
          <span className={total > remaining ? "error" : ""}>{rupees(total)}</span> <span className="muted">of {rupees(remaining)} that are left for this segment</span>
        </p>
      </div>
  );
}
