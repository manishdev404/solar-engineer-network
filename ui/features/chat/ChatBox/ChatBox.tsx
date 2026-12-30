"use client";
import { chatPostSchema } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";

export function ChatBox({ token, onSent }: { token: string | null; onSent: () => Promise<void> }) {
  const [body, setBody, clear] = useKept(`chat.text:${token ?? "staff"}`, "");
  const { busy, error, run } = useAction("chat.send");
  const send = () => void run(async () => { await api.sendChat(token, chatPostSchema.parse({ body })); clear(); await onSent(); });
  return (
    <form onSubmit={(event) => { event.preventDefault(); send(); }}>
      <label>Your message (Enter sends it, Shift + Enter starts a new line)
        <textarea rows={2} maxLength={1000} required value={body} onChange={(e) => setBody(e.target.value)}
          onKeyDown={(event) => {
            // While a person writes Telugu or Hindi, Enter can also choose a word.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (body.trim()) send();
          }} />
      </label>
      <button className="primary" disabled={busy || !body.trim()}>Send</button>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
