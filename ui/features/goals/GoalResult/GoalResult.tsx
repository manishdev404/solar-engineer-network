"use client";
import { planSchema } from "@testabc/shared";
import Link from "next/link";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import type { RunDetail, Step } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useOpenPage } from "@/lib/useOpenPage/useOpenPage";
import { isRunning } from "@/features/runs/isRunning/isRunning";
import { AudienceBoxes } from "../AudienceBoxes/AudienceBoxes";
import { ChosenCompanies } from "../ChosenCompanies/ChosenCompanies";

/** What a goal has now: how far it is, the companies, who was left out and why, and the campaign. */
export function GoalResult({ detail, steps, restart }: { detail: RunDetail; steps: Step[]; restart: () => void }) {
  const { run, leads, campaigns } = detail;
  const openPage = useOpenPage();
  const create = useAction(`goal.campaign:${run.id}`);
  const again = useAction(`goal.again:${run.id}`);
  const plan = planSchema.safeParse(run.plan).data;
  const running = isRunning(run.status);
  const said = steps.filter((step) => step.tool !== "model");
  const known = said.findLast((step) => step.node === "known" && step.status === "ok");
  const chosen = leads.filter((lead) => lead.rank !== null).length;
  const { audience } = run;
  const isShort = !running && audience?.asked != null && chosen > 0 && chosen < audience.asked;
  return (
    <>
      {running && (
        <div className="card" role="status">
          {known && <p><strong>{known.summary}</strong></p>}
          <p><strong>Now:</strong> {said.at(-1)?.summary ?? "Starting…"}</p>
        </div>
      )}
      {plan?.notUsed && <p className="muted">This part of the goal could not be used: {plan.notUsed}</p>}
      {campaigns.length > 0 && (
        <div className="card">
          <h2>The campaign is ready</h2>
          <p>{campaigns.length} {campaigns.length === 1 ? "segment" : "segments"}: {campaigns.map(({ segment_name }) => segment_name).join(", ")}</p>
          <Link className="button" href={`/campaigns/${run.id}`}>Open the campaign</Link>
        </div>
      )}
      {audience && chosen > 0 && (
        <>
          <h2>{isShort ? `Found ${chosen} of ${audience.asked}` : `${chosen} ${chosen === 1 ? "company" : "companies"}`} for {audience.place}</h2>
          {isShort && <p>Only companies that are ready are used. The list is not filled up with others.</p>}
          {audience.usedNearby && <p className="muted">The district itself had too few, so its neighbours were used too.</p>}
        </>
      )}
      {audience && !running && <AudienceBoxes audience={audience} chosenLabel="Chosen for this goal" name={`${run.id}:${run.status}:${audience.classes.chosen}`} load={() => api.behindGoal(run.id)} />}
      {run.status === "completed" && campaigns.length === 0 && chosen > 0 && (
        <div className="row">
          <button className="primary" disabled={create.busy} onClick={() => void create.run(async () => { await api.createCampaign(run.id); restart(); })}>
            {create.busy ? "Starting…" : "Create campaign"}</button>
        </div>
      )}
      {isShort && plan && !plan.fromChosen && (
        <div className="row">
          <button disabled={again.busy} onClick={() => void again.run(async () => openPage(`/goals/${(await api.startRun({ goal: run.goal })).runId}`))}>{again.busy ? "Starting…" : "Search for more"}</button>
          <span className="muted hint">Starts the same goal again. It keeps what we have, looks for new companies, and uses AI credit.</span>
        </div>
      )}
      <ErrorText>{create.error ?? again.error}</ErrorText>
      <ChosenCompanies run={run} leads={leads} />
    </>
  );
}
