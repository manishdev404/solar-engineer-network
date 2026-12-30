"use client";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { useAction } from "@/lib/useAction/useAction";

/** One tap, but never on page load: mail scanners open links by themselves. */
export function OptOutButton({ label, optOut, onDone }: { label: string; optOut: () => Promise<unknown>; onDone: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <div className="card">
      <button disabled={busy} onClick={() => void run(async () => { await optOut(); onDone(); })}>{label}</button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
