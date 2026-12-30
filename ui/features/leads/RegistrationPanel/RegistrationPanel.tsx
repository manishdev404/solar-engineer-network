"use client";
import { LANGUAGES, type RegistrationEmail } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { LANGUAGE_NAMES } from "@/features/joining/joinText/joinText";
import { api } from "@/lib/api/api";
import type { LeadDetail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";

/** The page where a company fills in its details and becomes our partner: its private link, and the email with it. */
export function RegistrationPanel({ lead, link, onChange }: {
  lead: LeadDetail["lead"]; link: string | null; onChange: () => Promise<void>;
}) {
  const [options, setOptions] = useKept<RegistrationEmail>(`registration.options:${lead.id}`, { language: null, note: null });
  const { busy, error, run } = useAction(`registration:${lead.id}`);
  return (
    <section className="card">
      <h2>Registration page</h2>
      <p className="muted">The company checks what we know, fills in the rest and becomes our partner. This updates the same record.
        {!lead.is_test && " This is a real company, so the page is only a preview: it cannot be submitted."}</p>
      {link ? <p><a href={link} target="_blank" rel="noreferrer">Open the registration page</a></p>
        : <button disabled={busy} onClick={() => void run(async () => { await api.registrationLink(lead.id); await onChange(); })}>Make the registration link</button>}
      <label>Anything to add to the email? (optional)
        <textarea rows={2} maxLength={1000} value={options.note ?? ""} onChange={(e) => setOptions({ ...options, note: e.target.value || null })} />
      </label>
      <div className="row">
        <label>Language of the email
          <select value={options.language ?? ""} onChange={(e) => setOptions({ ...options, language: LANGUAGES.find((one) => one === e.target.value) ?? null })}>
            <option value="">Same as the last email</option>
            {LANGUAGES.map((one) => <option key={one} value={one}>{LANGUAGE_NAMES[one]}</option>)}
          </select>
        </label>
        <button disabled={busy} onClick={() => void run(async () => { await api.registrationEmail(lead.id, options); await onChange(); })}>{busy ? "Working…" : "Write the registration email"}</button>
      </div>
      <p className="muted">The AI writes a message from their last answer, and the link is added below it. You read and approve it like every email. It takes the place of an email that is still a draft.</p>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
