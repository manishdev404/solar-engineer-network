"use client";
import { useState } from "react";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import type { SavedHandCheck } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useHandChecks } from "../HandChecks/HandChecks";

const MAX_LENGTH = 5000;
/** Our team looks a company up on Google. A mark without another source, also an older one, comes from there. */
const LOOKED_AT = "Google search";

/** Records whether one AI output was right, with one click. These numbers go into the AI report. */
export function HandCheck({ businessId, outputType, aiOutput: whole }: Pick<SavedHandCheck, "businessId" | "outputType" | "aiOutput">) {
  const aiOutput = whole.slice(0, MAX_LENGTH);
  const { checks, reload } = useHandChecks();
  const { busy, error, run } = useAction();
  const [value, setValue] = useState("");
  const [changing, setChanging] = useState(false);
  const saved = checks?.find((one) => one.businessId === businessId && one.outputType === outputType && one.aiOutput === aiOutput);
  const save = (isCorrect: boolean, correctValue: string | null = null) => void run(async () => {
    await api.handCheck({ businessId, outputType, aiOutput, isCorrect, correctValue, note: LOOKED_AT });
    await reload();
    setChanging(false);
  });
  return (
    <div>
      {saved && !changing ? (
        <p role="status"><strong>{saved.isCorrect ? "✓ You approved this" : "✗ You declined this"}</strong> <span className="muted">Source: {saved.note ?? LOOKED_AT}</span> <button className="link" onClick={() => setChanging(true)}>Change</button></p>
      ) : (
        <div className="row">
          <button disabled={busy} onClick={() => save(true)}>Mark as correct</button>
          <button disabled={busy} onClick={() => save(false)}>Mark as wrong</button>
        </div>
      )}
      {saved && !saved.isCorrect && !changing && (saved.correctValue ? <p className="muted">Correct is: {saved.correctValue}</p> : (
        <form className="row" onSubmit={(event) => { event.preventDefault(); save(false, value.trim()); }}>
          <label>What is correct? (optional)<input value={value} required maxLength={2000} onChange={(e) => setValue(e.target.value)} /></label>
          <button disabled={busy}>Add</button>
        </form>
      ))}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
