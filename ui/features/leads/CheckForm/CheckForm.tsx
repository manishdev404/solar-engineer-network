"use client";
import { CHECK_NAMES, checkInputSchema } from "@testabc/shared";
import { api } from "@/lib/api/api";
import type { LeadDetail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKeptForm } from "@/lib/useKeptForm/useKeptForm";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { label } from "@/lib/format/format";
import { SourceLink } from "@/components/SourceLink/SourceLink";
import { sourceName } from "../sourceName/sourceName";

const EMPTY = { checkName: "registration", result: "pass", detail: "", source: "", sourceUrl: "" };

const GOOGLE = "";
const OTHER = "other";
/** A person opens it and looks. The app itself never reads Google. */
const googleFor = ({ name, district, state }: LeadDetail["lead"]) => `https://www.google.com/search?${new URLSearchParams({ q: [name, district, state].filter(Boolean).join(" ") })}`;

/** A check done by a person. It always wins over the AI check. */
export function CheckForm({ lead, sources, onSaved }: { lead: LeadDetail["lead"]; sources: LeadDetail["sources"]; onSaved: () => Promise<void> }) {
  const businessId = lead.id;
  const { values, field, clear } = useKeptForm(`check:${businessId}`, EMPTY);
  const { busy, error, run } = useAction(`check.save:${businessId}`);
  const google = googleFor(lead);
  const known = [...new Map(sources.map((source) => [source.source_url, sourceName(source, lead.website)]))];
  const isOther = values.source === OTHER;
  // Without another source, the person has looked on Google.
  const sourceUrl = (isOther ? values.sourceUrl.trim() : known.find(([url]) => url === values.source)?.[0]) || google;
  return (
    <form className="card" onSubmit={(event) => {
      event.preventDefault();
      void run(async () => {
        const check = checkInputSchema.safeParse({ ...values, sourceUrl });
        if (!check.success) throw new Error(check.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "));
        await api.addCheck(businessId, check.data);
        clear();
        await onSaved();
      });
    }}>
      <strong>Add a check by hand</strong>
      <p className="muted">Use this when you found the proof yourself. It changes the score, so say where you saw it.</p>
      <div className="row">
        <label>Check<select {...field("checkName")}>{CHECK_NAMES.map((name) => <option key={name} value={name}>{label(name)}</option>)}</select></label>
        <label>Result<select {...field("result")}><option value="pass">Pass</option><option value="fail">Fail</option><option value="unknown">Unknown</option></select></label>
      </div>
      <label>Note (only the status, legal name and registration date)<textarea {...field("detail")} required maxLength={2000} rows={2} /></label>
      <label>Where did you see it?
        <select {...field("source")}>
          <option value={GOOGLE}>Google search</option>
          {known.map(([url, name]) => <option key={url} value={url}>{name}</option>)}
          <option value={OTHER}>Another page</option>
        </select>
      </label>
      {!isOther && <p className="muted">Open it and check: <SourceLink url={sourceUrl}>{sourceUrl === google ? "Google search for this company" : undefined}</SourceLink></p>}
      {isOther && <label>Link of the page (empty means Google search)<input {...field("sourceUrl")} type="url" placeholder="https://" /></label>}
      <button className="primary" disabled={busy}>Save and score again</button>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
