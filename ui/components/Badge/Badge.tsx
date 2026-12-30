import { label } from "@/lib/format/format";

export function Badge({ value }: { value: string | null }) {
  return <span className={`badge ${value ?? ""}`}>{label(value)}</span>;
}
