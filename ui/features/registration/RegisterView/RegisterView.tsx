"use client";
import { type Language, LANGUAGES } from "@testabc/shared";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { LANGUAGE_NAMES, TEXT } from "@/features/joining/joinText/joinText";
import { OfferCard } from "@/features/joining/OfferCard/OfferCard";
import { OptOutButton } from "@/features/joining/OptOutButton/OptOutButton";
import { StandingCard } from "@/features/joining/StandingCard/StandingCard";
import { api, ApiError } from "@/lib/api/api";
import { errorMessage } from "@/lib/errorMessage/errorMessage";
import type { KnownCompany, Offer, Standing } from "@/lib/types/types";
import { RegisterForm } from "../RegisterForm/RegisterForm";
import { REGISTER_TEXT } from "../registerText/registerText";

type Screen = "loading" | "form" | "registered" | "opted_out" | "bad_link" | "not_open" | "error";
const SCREEN_FOR: Record<string, Screen> = { OPTED_OUT: "opted_out", BAD_LINK: "bad_link", NOT_APPROVED: "not_open" };

/** Opened from the private link in a campaign message or in the registration email. The token in the address says which company it is. */
export function RegisterView() {
  const { token } = useParams<{ token: string }>();
  const [screen, setScreen] = useState<Screen>("loading");
  const [language, setLanguage] = useState<Language>("en");
  const [company, setCompany] = useState<KnownCompany | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [standing, setStanding] = useState<Standing | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const t = REGISTER_TEXT[language];
  const join = TEXT[language];

  useEffect(() => {
    api.registration(token).then((loaded) => {
      setLanguage(loaded.language);
      setCompany(loaded.company);
      setOffer(loaded.offer);
      setStanding(loaded.standing);
      setScreen(loaded.registered ? "registered" : "form");
    }).catch((failure: unknown) => {
      setProblem(errorMessage(failure));
      setScreen((failure instanceof ApiError && SCREEN_FOR[failure.code]) || "error");
    });
  }, [token]);

  const optOut = <OptOutButton label={join.optOut} optOut={() => api.leave(token)} onDone={() => setScreen("opted_out")} />;
  return (
    <main className="form-page" lang={language}>
      <p className="card"><strong>TEST</strong> {join.test}</p>
      <label>Language
        <select value={language} onChange={(e) => setLanguage(LANGUAGES.find((one) => one === e.target.value) ?? "en")}>
          {LANGUAGES.map((one) => <option key={one} value={one}>{LANGUAGE_NAMES[one]}</option>)}
        </select>
      </label>
      {screen === "loading" && <p>…</p>}
      {screen === "error" && <ErrorText>{problem}</ErrorText>}
      {screen === "bad_link" && <p>{join.badLink}</p>}
      {screen === "not_open" && <><p>{join.notOpen}</p>{optOut}</>}
      {screen === "opted_out" && <p>{join.optedOut}</p>}
      {screen === "registered" && <><h1>{t.done}</h1>{standing && <StandingCard standing={standing} text={join} />}{optOut}</>}
      {screen === "form" && company && (
        <>
          <h1>{t.title}</h1>
          {offer && <OfferCard offer={offer} text={join} />}
          <p>{t.intro}</p>
          <RegisterForm token={token} language={language} company={company} onRegistered={(mine) => { setStanding(mine); setScreen("registered"); window.scrollTo(0, 0); }} />
          {optOut}
        </>
      )}
    </main>
  );
}
