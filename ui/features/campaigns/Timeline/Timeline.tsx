"use client";
import { RESPONSE_LABELS } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { KeptDetails } from "@/components/KeptDetails/KeptDetails";
import { EnglishText } from "@/features/leads/EnglishText/EnglishText";
import { api } from "@/lib/api/api";
import { when } from "@/lib/format/format";
import type { CampaignEmail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import styles from "./Timeline.module.css";

const titleOf = (email: CampaignEmail, index: number) => (email.direction === "in" ? "Their reply" : index === 0 ? "First email" : "Follow-up");

export const isOnItsWay = ({ delivery }: CampaignEmail) => delivery === "queued" || delivery === "sending";

/** Only for an email that has not arrived yet. */
function Delivery({ email, refresh }: { email: CampaignEmail; refresh: () => Promise<void> }) {
  const { busy, error, run } = useAction(`email.retry:${email.id}`);
  if (isOnItsWay(email)) return <p className={styles.reading} role="status"><span className="badge running">On its way</span>{email.delivery_error && <span className="muted"> {email.delivery_error} It is tried again by itself.</span>}</p>;
  if (email.delivery !== "failed") return null;
  return (
    <div className={styles.reading}>
      <span className="badge failed">Not sent</span> <span className="muted">{email.delivery_error}</span>{" "}
      <button disabled={busy} onClick={() => void run(async () => { await api.retryEmail(email.id); await refresh(); })}>Try again</button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** Every email with one company, oldest first. Only the newest one is open, so the page stays short. */
export function Timeline({ emails, refresh }: { emails: CampaignEmail[]; refresh: () => Promise<void> }) {
  return (
    <ol className={styles.line}>
      {emails.map((email, index) => (
        <li key={email.id} className={email.direction === "in" ? styles.in : undefined}>
          <KeptDetails name={`timeline:${email.id}`} startOpen={index === emails.length - 1}
            title={<><strong>{titleOf(email, index)}</strong> · {email.subject} <span className="muted">{email.sent_at && when(email.sent_at)}</span></>}>
            <p className={styles.body} lang={email.language ?? undefined}>{email.body}</p>
            <EnglishText id={email.id} title="In English" text={email.english} />
          </KeptDetails>
          <Delivery email={email} refresh={refresh} />
          {email.direction === "in" && (
            <p className={styles.reading}>
              {email.response ? <span className={`badge ${email.response}`}>{RESPONSE_LABELS[email.response]}{email.response_level && ` · ${email.response_level}`}</span> : <span className="muted">The AI is reading this reply.</span>}
              {email.response_quote && <span className="muted"> because of “{email.response_quote}”</span>}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}
