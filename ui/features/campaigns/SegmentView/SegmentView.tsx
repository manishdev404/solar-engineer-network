"use client";
import type { Audience, Extra, Template } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { Loading } from "@/components/Loading/Loading";
import { Tabs } from "@/components/Tabs/Tabs";
import { api } from "@/lib/api/api";
import { useEvery } from "@/lib/useEvery/useEvery";
import { useKept, useKeptInMemory } from "@/lib/useKept/useKept";
import { useLoad } from "@/lib/useLoad/useLoad";
import { ConversationView } from "../ConversationView/ConversationView";
import { DecisionPanel } from "../DecisionPanel/DecisionPanel";
import { MemberPanel } from "../MemberPanel/MemberPanel";
import { MessagePanel } from "../MessagePanel/MessagePanel";
import { OfferPanel } from "../OfferPanel/OfferPanel";
import { PastStep } from "../PastStep/PastStep";
import { ResultsPanel } from "../ResultsTable/ResultsPanel";
import { SendPanel } from "../SendPanel/SendPanel";
import { StageLine, stepOf } from "../StageLine/StageLine";
import { isOnItsWay } from "../Timeline/Timeline";
import { VersionChooser } from "../VersionChooser/VersionChooser";
import { AboutPanel } from "./AboutPanel";
import styles from "./SegmentView.module.css";

const LOOK_AGAIN_MS = 20_000;
/** While emails are on their way, which takes a few seconds. */
const QUEUE_LOOK_MS = 3_000;
/** Only what is not saved yet. */
export interface SegmentEdits { extras?: Extra[]; templates?: Template[] }
type Part = "conversations" | "email" | "companies" | "offer" | "results" | "about";

/** One segment: what to do now at the top, and below it one part at a time. */
export function SegmentView({ id, audience, onChanged }: { id: string; audience: Audience | null; onChanged: () => Promise<void> }) {
  const { data, error, reload } = useLoad(`segment:${id}`, () => api.segment(id));
  const [edits, setEdits, clearEdits] = useKept<SegmentEdits>(`segment.edits:${id}`, {});
  const [part, setPart] = useKept<Part | "">(`segment.tab:${id}`, "");
  // Only what a person looks at. The segment itself never goes back, and a refresh opens the step of now.
  const [past, setPast, closePast] = useKeptInMemory<number | null>(`segment.step:${id}`, null);
  useEvery(LOOK_AGAIN_MS, data?.campaign.stage === "sent", () => Promise.all([reload(), onChanged()]));
  useEvery(QUEUE_LOOK_MS, data?.members.some(({ sent }) => sent.some(isOnItsWay)) ?? false, reload);
  if (!data) return <Loading error={error} />;
  const { campaign, members, templates } = data;
  const { stage } = campaign;
  const now = stepOf(stage);
  const viewed = past !== null && past < now ? past : now;
  const stageLine = <StageLine stage={stage} viewed={viewed} onView={(step) => (step < now ? setPast(step) : closePast())} />;
  if (viewed < now) return <>{stageLine}<ErrorText>{error}</ErrorText><PastStep detail={data} step={viewed} onBack={closePast} /></>;
  const refresh = async () => { await Promise.all([reload(), onChanged()]); };
  const isDraft = stage === "review";
  const wasSent = ["sent", "ended"].includes(stage);
  const edit = (change: SegmentEdits) => setEdits((old) => ({ ...old, ...change }));
  const shown = isDraft ? edits : {};
  const unsaved = isDraft && Object.keys(edits).length > 0;
  const todo = stage === "sent" ? members.filter((one) => one.draft || one.step === "answer").length : 0;
  const parts: { value: Part; text: string }[] = [
    { value: "companies", text: "Companies" },
    ...(wasSent ? [{ value: "conversations" as const, text: `Conversations${todo > 0 ? ` (${todo} to do)` : ""}` }] : []),
    { value: "offer", text: "Offer" }, { value: "email", text: wasSent ? "First email" : "Email" },
    ...(wasSent ? [{ value: "results" as const, text: "Results" }] : []), { value: "about", text: "About" },
  ];
  // Before it is sent, the email is what a person has to work on.
  const open = parts.find(({ value }) => value === part)?.value ?? (wasSent ? "companies" : "email");
  return (
    <>
      {stageLine}
      {campaign.reject_reason && <p className="error">Rejected: {campaign.reject_reason}</p>}
      <ErrorText>{error}</ErrorText>
      <DecisionPanel campaign={campaign} edits={edits} unsaved={unsaved} refresh={refresh} onSaved={async () => { await refresh(); clearEdits(); }} onDropped={clearEdits} />
      {["approved", "sent", "ended"].includes(stage) && <SendPanel detail={data} refresh={refresh} />}
      <div className={styles.parts}><Tabs label="Parts of this segment" value={open} onChange={setPart} options={parts} /></div>
      {open === "conversations" && <ConversationView detail={data} refresh={refresh} />}
      {open === "email" && (["choose", "write_rest"].includes(stage) ? <VersionChooser detail={data} refresh={refresh} />
        : templates.length > 0 ? <MessagePanel detail={data} templates={shown.templates ?? templates} locked={!isDraft} onEdit={(changed) => edit({ templates: changed })} />
          : <p className="muted">No email was chosen for this segment.</p>)}
      {open === "companies" && <MemberPanel detail={data} refresh={refresh} />}
      {open === "offer" && <OfferPanel detail={data} extras={shown.extras} locked={!isDraft} onEdit={(extras) => edit({ extras })} />}
      {open === "results" && <ResultsPanel detail={data} refresh={refresh} />}
      {open === "about" && <AboutPanel detail={data} audience={audience} />}
    </>
  );
}
