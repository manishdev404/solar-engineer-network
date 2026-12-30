"use client";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";

/** Sends the approved email to our own inbox. For a real company its test copy keeps the conversation, and this page shows it. */
export function SendToInbox({ leadId, inbox, onDone }: { leadId: string; inbox: string; onDone: () => Promise<void> }) {
  const { busy, error, run } = useAction(`email.send:${leadId}`);
  return (
    <>
      <button className="primary" disabled={busy} onClick={() => void run(async () => {
        await api.sendEmail(leadId);
        await onDone();
      })}>{busy ? "Sending…" : `Send to ${inbox}`}</button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
