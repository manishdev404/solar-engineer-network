"use client";
import { type Language, PARTNER_KINDS, REGISTRATION_CONSENT, registrationFormSchema, SHIRT_SIZES } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { DistrictFields } from "@/features/joining/DistrictFields/DistrictFields";
import { TEXT } from "@/features/joining/joinText/joinText";
import { api } from "@/lib/api/api";
import { parseForm } from "@/lib/parseForm/parseForm";
import type { KnownCompany, Standing } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { REGISTER_TEXT } from "../registerText/registerText";

const listOf = (value: FormDataEntryValue | null) => String(value ?? "").split(",").map((part) => part.trim()).filter(Boolean);
const numberOf = (value: FormDataEntryValue | null) => (value ? Number(value) : null);

/** Starts with what we know. What the company sends replaces it. */
export function RegisterForm({ token, language, company, onRegistered }: {
  token: string; language: Language; company: KnownCompany; onRegistered: (standing: Standing | null) => void;
}) {
  const { busy, error, run } = useAction(`register:${token}`);
  const t = REGISTER_TEXT[language];
  const join = TEXT[language];
  const optional = (label: string) => `${label} (${t.optional})`;
  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const one = (name: string) => values.get(name);
      void run(async () => {
        const form = parseForm(registrationFormSchema, {
          companyName: one("companyName"), kind: one("kind"), website: one("website"), gstin: one("gstin"),
          address: one("address"), state: one("state"), district: one("district"), pincode: one("pincode"),
          services: listOf(one("services")), engineers: numberOf(one("engineers")), years: numberOf(one("years")), areas: one("areas"),
          projects: one("projects"), capacity: one("capacity"), certificates: one("certificates"), shirtSize: one("shirtSize"),
          fullName: one("fullName"), displayName: one("displayName"), phone: one("phone"), email: one("email"), referralCode: one("referralCode") || null,
          language, consent: one("consent") === "on",
        });
        onRegistered((await api.register(token, form)).standing);
      });
    }}>
      <fieldset><legend>{t.company}</legend>
        <label>{t.companyName}<input name="companyName" required minLength={2} maxLength={200} defaultValue={company.companyName} autoComplete="organization" /></label>
        <label>{t.kind}
          <select name="kind" required defaultValue={company.kind === "unknown" ? "" : company.kind}>
            <option value="">{join.choose}</option>
            {PARTNER_KINDS.options.map((kind) => <option key={kind} value={kind}>{t.kinds[kind]}</option>)}
          </select>
        </label>
        <label>{t.address}<textarea name="address" required minLength={5} maxLength={500} rows={2} defaultValue={company.address ?? ""} /></label>
        <DistrictFields text={join} start={company} />
        <label>{t.pincode}<input name="pincode" required inputMode="numeric" pattern="[1-9][0-9]{5}" title="6 digits" defaultValue={company.pincode ?? ""} /></label>
        <label>{optional(t.website)}<input name="website" maxLength={300} defaultValue={company.website ?? ""} /></label>
        <label>{optional(t.gstin)}<input name="gstin" maxLength={20} autoComplete="off" defaultValue={company.gstin ?? ""} /></label>
      </fieldset>
      <fieldset><legend>{t.work}</legend>
        <label>{t.services}<input name="services" required defaultValue={company.services.join(", ")} /></label>
        <label>{optional(t.engineers)}<input name="engineers" type="number" min={1} max={100000} /></label>
        <label>{optional(t.years)}<input name="years" type="number" min={0} max={150} /></label>
        <label>{optional(t.areas)}<input name="areas" maxLength={300} defaultValue={company.areas ?? ""} /></label>
        <label>{optional(t.projects)}<input name="projects" maxLength={100} defaultValue={company.projects ?? ""} /></label>
        <label>{optional(t.capacity)}<input name="capacity" maxLength={100} defaultValue={company.capacity ?? ""} /></label>
        <label>{optional(t.certificates)}<input name="certificates" maxLength={300} defaultValue={company.certificates ?? ""} /></label>
      </fieldset>
      <fieldset><legend>{t.person}</legend>
        <label>{t.contact}<input name="fullName" required minLength={2} maxLength={100} defaultValue={company.fullName ?? ""} autoComplete="name" /></label>
        <label>{join.displayName}<input name="displayName" required minLength={2} maxLength={40} /></label>
        <label>{join.phone}<input name="phone" type="tel" required defaultValue={company.phone ?? ""} autoComplete="tel" /></label>
        <label>{t.email}<input name="email" type="email" required defaultValue={company.email ?? ""} autoComplete="email" /></label>
        <label>{join.referral}<input name="referralCode" maxLength={20} autoComplete="off" /></label>
        <label>{t.shirtSize}
          <select name="shirtSize" required defaultValue=""><option value="">{join.choose}</option>{SHIRT_SIZES.map((size) => <option key={size}>{size}</option>)}</select>
        </label>
      </fieldset>
      <label><input type="checkbox" name="consent" required /> {REGISTRATION_CONSENT[language]}</label>
      <button className="primary" disabled={busy}>{t.submit}</button>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
