"use client";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { KeptDetails } from "@/components/KeptDetails/KeptDetails";
import { api } from "@/lib/api/api";
import type { Version } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";
import { useKeptForm } from "@/lib/useKeptForm/useKeptForm";
import styles from "./VersionCard.module.css";

interface Shared { segmentId: string; version: Version; refresh: () => Promise<void> }

function EditByHand({ segmentId, version, refresh, disabled }: Shared & { disabled: boolean }) {
  const { angle, subject, body } = version;
  const { values, field, clear } = useKeptForm(`version:${version.id}`, { angle, subject, body });
  const { busy, error, run } = useAction(`version.edit:${version.id}`);
  return (
    <KeptDetails name={`version.edit:${version.id}`} title="Edit by hand">
      <form onSubmit={(event) => { event.preventDefault(); void run(async () => { await api.editVersion(segmentId, version.id, values); clear(); await refresh(); }); }}>
        <label>Reason to join<input {...field("angle")} required maxLength={300} /></label>
        <label>Subject<input {...field("subject")} required minLength={3} maxLength={100} /></label>
        <label>Text<textarea {...field("body")} required rows={10} /></label>
        <button disabled={busy || disabled}>{busy ? "Saving…" : "Save as a new version"}</button>
        <ErrorText>{error}</ErrorText>
      </form>
    </KeptDetails>
  );
}

/** One base email. Regenerating and editing add a new version, and this one stays. */
export function VersionCard({ segmentId, version, isChosen, isFull, choosing, onChoose, refresh }: Shared & {
  isChosen: boolean; isFull: boolean; choosing: boolean; onChoose: () => void;
}) {
  const [prompt, setPrompt, clearPrompt] = useKept(`version.prompt:${version.id}`, "");
  const { busy, error, run } = useAction(`version.regenerate:${version.id}`);
  return (
    <article className={`card ${styles.card} ${isChosen ? styles.chosen : ""}`}>
      <div><strong>Version {version.number}</strong><div className="muted">Reason to join: {version.angle}</div></div>
      {version.prompt && <div className="muted">Written again for: “{version.prompt}”</div>}
      {version.written_by === "person" && <div className="muted">Edited by hand</div>}
      <div className={styles.subject}>{version.subject}</div>
      <p className={styles.body}>{version.body}</p>
      <div className={styles.actions}>
        <button className="primary" disabled={choosing || busy} onClick={onChoose}>{isChosen ? "Use again" : "Use this email"}</button>
        <KeptDetails name={`version.again:${version.id}`} title="Write it again"><form onSubmit={(event) => { event.preventDefault(); void run(async () => { await api.regenerate(segmentId, version.id, prompt); clearPrompt(); await refresh(); }); }}>
          <label>What should be different?
            <textarea rows={2} required minLength={3} maxLength={1000} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Shorter, and start with the training" />
          </label>
          <button disabled={busy || isFull || choosing}>{busy ? "Writing…" : "Regenerate"}</button>
        </form></KeptDetails>
        <ErrorText>{error}</ErrorText>
        <EditByHand segmentId={segmentId} version={version} refresh={refresh} disabled={isFull} />
      </div>
    </article>
  );
}
