import { partialReason } from "@testabc/shared";
import Link from "next/link";

/** For a run that went to its end: how many companies are not complete, and where a person can look for them again. */
export function PartialNote({ failures, error, href }: { failures: number; error: string | null; href: string }) {
  const reason = partialReason(error);
  if (failures === 0) return reason ? <p className="muted">All steps done. {reason}.</p> : null;
  return (
    <>
      <p>All steps done. <Link href={href}>{failures} {failures === 1 ? "company is" : "companies are"} on the Failure list</Link>. You can look again for them there.</p>
      {reason && <p className="muted">{reason}.</p>}
    </>
  );
}
