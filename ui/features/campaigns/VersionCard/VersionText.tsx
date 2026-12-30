import type { ReactNode } from "react";
import type { Version } from "@/lib/types/types";
import styles from "./VersionCard.module.css";

/** One base email to read. What can be done with it, if anything, comes in as `children`. */
export function VersionText({ version, isChosen, children }: { version: Version; isChosen: boolean; children?: ReactNode }) {
  return (
    <article className={`card ${styles.card} ${isChosen ? styles.chosen : ""}`}>
      <div><strong>Version {version.number}</strong> {isChosen && <span className="badge approved">Chosen</span>}<div className="muted">Reason to join: {version.angle}</div></div>
      {version.prompt && <div className="muted">Written again for: “{version.prompt}”</div>}
      {version.written_by === "person" && <div className="muted">Edited by hand</div>}
      <div className={styles.subject}>{version.subject}</div>
      <p className={styles.body}>{version.body}</p>
      {children}
    </article>
  );
}
