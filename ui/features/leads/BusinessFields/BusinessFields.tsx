import type { DuplicateSide } from "@/lib/types/types";

const FIELDS = ["name", "gstin", "phone", "address", "district", "pincode", "website"] as const;

export function BusinessFields({ business }: { business: DuplicateSide }) {
  return <div>{FIELDS.map((field) => <div key={field}><span className="muted">{field}:</span> {business[field] ?? "–"}</div>)}</div>;
}
