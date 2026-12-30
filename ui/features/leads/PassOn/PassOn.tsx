"use client";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";
import { useKeptInMemory } from "@/lib/useKept/useKept";

/** For testers: a person copies the approved email and passes it on. The app itself sends nothing. */
export function PassOn({ leadId, canPass, onDone }: { leadId: string; canPass: boolean; onDone: () => Promise<void> }) {
  const { busy, error, run } = useAction(`email.pass:${leadId}`);
  const [copied, setCopied] = useKeptInMemory<boolean | null>(`email.passed:${leadId}`, null);
  return (
    <>
      {canPass && <button className="primary" disabled={busy} onClick={() => void run(async () => {
        const { text } = await api.passOnEmail(leadId);
        // Some browsers refuse to copy. The text is in the conversation either way.
        setCopied(await navigator.clipboard?.writeText(text).then(() => true, () => false) ?? false);
        await onDone();
      })}>Copy it, I pass it on myself</button>}
      {copied !== null && !canPass && <p className="muted">{copied ? "Copied." : "Copy the text from the conversation."} Pass it on yourself, then paste the answer below.</p>}
      <ErrorText>{error}</ErrorText>
    </>
  );
}
