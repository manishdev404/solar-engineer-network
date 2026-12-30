"use client";
import { type LeadEdit, leadEditSchema } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { PlaceSelect } from "@/components/PlaceSelect/PlaceSelect";
import { api } from "@/lib/api/api";
import { parseForm } from "@/lib/parseForm/parseForm";
import { ALL_STATES } from "@/lib/places/places";
import type { LeadDetail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKeptForm } from "@/lib/useKeptForm/useKeptForm";

type Lead = LeadDetail["lead"];
const textsOf = (lead: Lead) => ({
  name: lead.name, phone: lead.phone ?? "", email: lead.email ?? "", website: lead.website ?? "", gstin: lead.gstin ?? "",
  state: lead.state ?? "", district: lead.district ?? "", pincode: lead.pincode ?? "", address: lead.address ?? "",
  registered_state: lead.registered_state ?? "", services: lead.services.join(", "),
});

/** A person corrects what the sources got wrong. Half-made changes stay when they look at another tab. */
export function EditFacts({ lead, onDone, onSaved }: { lead: Lead; onDone: () => void; onSaved: () => Promise<void> }) {
  const start = textsOf(lead);
  const { values, field, set, clear } = useKeptForm(`lead.edit:${lead.id}`, start);
  const { busy, error, run } = useAction(`lead.edit:${lead.id}`);
  const { state, district, pincode } = values;
  const close = () => { clear(); onDone(); };
  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      void run(async () => {
        // Only what changed, so that a value which somebody else corrected in the meantime is not put back.
        const changed = Object.entries(values).filter(([name, value]) => value.trim() !== start[name as keyof typeof start]);
        const edit: LeadEdit = parseForm(leadEditSchema, Object.fromEntries(changed.map(([name, value]) =>
          [name, name === "services" ? value.split(",").map((one) => one.trim()).filter(Boolean) : value])));
        if (changed.length > 0) await api.editLead(lead.id, edit);
        await onSaved();
        close();
      });
    }}>
      <label>Company name<input {...field("name")} required minLength={2} maxLength={200} /></label>
      <label>Phone<input {...field("phone")} type="tel" maxLength={60} /></label>
      <label>Email<input {...field("email")} type="email" /></label>
      <label>Website<input {...field("website")} maxLength={300} /></label>
      <label>GSTIN<input {...field("gstin")} maxLength={20} autoComplete="off" /></label>
      <PlaceSelect value={{ state, district, pincode }} onChange={(place) => set({ ...place })} emptyText="Not known" />
      <label>Address<textarea {...field("address")} rows={2} maxLength={500} /></label>
      <label>Registered in
        <select {...field("registered_state")}><option value="">Not known</option>{ALL_STATES.map((name) => <option key={name}>{name}</option>)}</select>
      </label>
      <label>Services, separated by commas<input {...field("services")} /></label>
      <div className="row">
        <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" disabled={busy} onClick={close}>Cancel</button>
      </div>
      <p className="muted">The old values stay in the audit log. An empty field counts as missing.</p>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
