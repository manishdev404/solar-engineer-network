"use client";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { KeptDetails } from "@/components/KeptDetails/KeptDetails";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";

/** For a reply that came to another mailbox or by phone. */
export function PasteReply({ leadId, onSaved }: { leadId: string; onSaved: () => Promise<void> }) {
  const [text, setText, clear] = useKept(`reply:${leadId}`, "");
  const { busy, error, run } = useAction(`reply.save:${leadId}`);
  return (
    <KeptDetails name={`reply:${leadId}`} title="Paste a reply that came somewhere else">
      <form onSubmit={(event) => {
        event.preventDefault();
        void run(async () => { await api.pasteReply(leadId, text); clear(); await onSaved(); });
      }}>
        <label>Their reply<textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} required maxLength={20_000} /></label>
        <button disabled={busy}>{busy ? "Reading…" : "Save and read"}</button>
        <ErrorText>{error}</ErrorText>
      </form>
    </KeptDetails>
  );
}
