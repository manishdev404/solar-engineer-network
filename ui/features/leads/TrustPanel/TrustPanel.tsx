import { Badge } from "@/components/Badge/Badge";
import { label } from "@/lib/format/format";
import type { LeadDetail } from "@/lib/types/types";
import styles from "./TrustPanel.module.css";

/** The backend writes a check as "address: pass, 15 of 15. Why". Every other line is a plain sentence. */
const CHECK = /^([a-z_]+): (pass|fail|unknown), ([^.]+)\. (.+)$/s;
const title = (name: string) => label(name).replace(/^./, (letter) => letter.toUpperCase());

/** Why the company has this score. Code works it out, and every line comes from a check below. */
export function TrustPanel({ latest }: { latest: LeadDetail["scores"][number] | undefined }) {
  const lines = (latest?.reasons ?? []).map((reason) => ({ reason, check: CHECK.exec(reason) }));
  return (
    <section className="card">
      <h2>Why this score</h2>
      {!latest && <p className="muted">Not scored yet. "Look again" on the failure list scores it.</p>}
      <ul className={styles.list}>
        {lines.filter(({ check }) => check).map(({ reason, check }) => (
          <li key={reason}><div className={styles.name}>{title(check?.[1] ?? "")}<Badge value={check?.[2] ?? null} /></div><span className="muted">{check?.[4]}</span></li>
        ))}
        {lines.filter(({ check }) => !check).map(({ reason }) => <li key={reason} className="muted">{reason}</li>)}
      </ul>
    </section>
  );
}
