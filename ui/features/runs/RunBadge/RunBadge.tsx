import { Badge } from "@/components/Badge/Badge";

/** A run that went to its end is a success. It is a partial one when some of its companies are on the failure list. */
export function RunBadge({ run, failures = 0 }: { run: { status: string; error: string | null }; failures?: number }) {
  const { status, error } = run;
  return <Badge value={status !== "completed" ? status : failures > 0 || error ? "partial_success" : "success"} />;
}
