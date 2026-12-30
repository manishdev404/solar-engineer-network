/** A follow-up keeps the subject of the conversation, so that it arrives in the same thread. */
export function SubjectField({ subject, language, onChange }: { subject: string; language: string | null; onChange: (subject: string) => void }) {
  if (/^re:/i.test(subject)) return <p>Subject: <strong lang={language ?? undefined}>{subject}</strong> <span className="muted">In the same email thread, so it cannot be changed.</span></p>;
  return <label>Subject<input lang={language ?? undefined} value={subject} maxLength={150} onChange={(event) => onChange(event.target.value)} /></label>;
}
