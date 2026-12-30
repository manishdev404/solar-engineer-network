"use client";
import { useState } from "react";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { LANGUAGE } from "@/features/campaigns/LanguageNames/languageNames";
import { api } from "@/lib/api/api";
import type { EmailOption } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";
import { useLoad } from "@/lib/useLoad/useLoad";
import { EnglishText } from "../EnglishText/EnglishText";
import styles from "./EmailChoice.module.css";

const NUMBERS = [1, 2] as const;

/** The one that is open: read it, ask for a change, or use it. */
function OpenOption({ leadId, option, reload, onChosen }: { leadId: string; option: EmailOption; reload: () => Promise<void>; onChosen: () => Promise<void> }) {
  const [suggestion, setSuggestion, clear] = useKept(`option.suggestion:${option.id}`, "");
  const rewrite = useAction(`option.rewrite:${option.id}`);
  const choose = useAction(`option.choose:${leadId}`);
  const busy = rewrite.busy || choose.busy;
  return (
    <div className={`card ${styles.open}`}>
      <div>
        <strong className={styles.subject} lang={option.language}>{option.subject}</strong>
        <p className={styles.body} lang={option.language}>{option.body}</p>
        <EnglishText id={option.id} title="In English" text={option.english} />
      </div>
      <div>
        <button className="primary" disabled={busy} onClick={() => void choose.run(async () => { await api.chooseOption(leadId, option.id); await onChosen(); })}>Use this email</button>
        <form onSubmit={(event) => { event.preventDefault(); void rewrite.run(async () => { await api.rewriteOption(leadId, option.id, suggestion); clear(); await reload(); }); }}>
          <label>What should be different?
            <textarea rows={3} required minLength={3} maxLength={1000} value={suggestion} onChange={(e) => setSuggestion(e.target.value)} placeholder="Shorter, and mention our training in January" /></label>
          <button disabled={busy}>{rewrite.busy ? "Writing…" : "Regenerate this one"}</button>
        </form>
        {option.note && <p className="muted">Written again for: “{option.note}”</p>}
        <ErrorText>{rewrite.error ?? choose.error}</ErrorText>
      </div>
    </div>
  );
}

/** Four first emails: two in English and two in the language of the company. Pointing at one shows it. */
export function EmailChoice({ leadId, onChosen }: { leadId: string; onChosen: () => Promise<void> }) {
  const { data, error, reload } = useLoad(`email.options:${leadId}`, () => api.emailOptions(leadId));
  const write = useAction(`option.write:${leadId}`);
  const [open, setOpen] = useState("");
  if (!data) return <ErrorText>{error}</ErrorText>;
  const { languages, options } = data;
  const shown = options.filter((one) => languages.includes(one.language));
  const option = shown.find(({ id }) => id === open) ?? shown.find(({ language }) => language === "en") ?? shown[0];
  const names = languages.map((one) => LANGUAGE[one]).join(" and ");
  return (
    <>
      {option && <p className="muted">Choose the first email. Point at one to read it.</p>}
      {option && (
        <ul className={styles.choices} aria-label="Emails to choose from">
          {languages.flatMap((language) => NUMBERS.map((number) => {
            const one = shown.find((each) => each.language === language && each.number === number);
            const title = <strong>{LANGUAGE[language]} {number}</strong>;
            return <li key={`${language}${number}`}>{one
              ? <button type="button" aria-pressed={one.id === option.id} onMouseEnter={() => setOpen(one.id)} onFocus={() => setOpen(one.id)} onClick={() => setOpen(one.id)}>{title}<span className="muted" lang={language}>{one.subject}</span></button>
              : <button type="button" disabled>{title}<span className="muted">Not written</span></button>}</li>;
          }))}
        </ul>
      )}
      {option && <OpenOption key={option.id} leadId={leadId} option={option} reload={reload} onChosen={onChosen} />}
      {!option && <p className="muted">The AI writes two emails in {names}, from what we know about this company. You choose one.</p>}
      <button className={option ? undefined : "primary"} disabled={write.busy} onClick={() => void write.run(async () => { await api.writeOptions(leadId); await reload(); })}>
        {write.busy ? "Writing four emails…" : option ? "Write all four again" : "Write the emails"}</button>
      <ErrorText>{write.error ?? error}</ErrorText>
    </>
  );
}
