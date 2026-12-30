"use client";
import type { LeadStage } from "@testabc/shared";
import { Suspense, useCallback } from "react";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { Pages } from "@/components/Pages/Pages";
import { api, type LeadSearch } from "@/lib/api/api";
import { completePincode } from "@/lib/places/places";
import { useKept } from "@/lib/useKept/useKept";
import { useLinkFilter } from "@/lib/useLinkFilter/useLinkFilter";
import { useLoad } from "@/lib/useLoad/useLoad";
import { usePages } from "@/lib/usePages/usePages";
import { LeadFilters } from "../LeadFilters/LeadFilters";
import { LeadTable } from "../LeadTable/LeadTable";
import { StageFilter } from "../StageFilter/StageFilter";

const KEY = "leads.filter";
const ALL: LeadSearch & { stage: LeadStage | "" } = {
  stage: "", search: "", phone: "", address: "", state: "", district: "", pincode: "", verdict: "", response: "", runId: "", datasetId: "",
};

function Leads() {
  const [kept, setKept, clear] = useKept(KEY, ALL);
  const { stage, ...filter } = kept;
  const change = useCallback((part: Partial<typeof ALL>) => setKept((old) => ({ ...old, ...part })), [setKept]);
  const applied = { ...filter, pincode: completePincode(filter.pincode) };
  const key = JSON.stringify(applied);
  const pages = usePages("leads", `${stage}${key}`);
  const { page, size } = pages;
  const { data, error } = useLoad(`leads:${stage}${key}:${page}/${size}`, () => api.leads({ ...applied, stage, page, size }));
  const counts = useLoad(`leadCounts:${key}`, () => api.leadCounts(applied));
  return (
    <>
      <h1>Leads {data && `(${data.total})`}</h1>
      <StageFilter stage={stage} counts={counts.data} onChange={(stage) => change({ stage })} />
      <LeadFilters filter={filter} onChange={change} />
      {Object.values(kept).some(Boolean) && <p><button onClick={clear}>Clear filters</button></p>}
      <ErrorText>{error}</ErrorText>
      {data && <Pages pages={pages} page={data.page} total={data.total}><LeadTable leads={data.rows} /></Pages>}
    </>
  );
}

function FromLink() {
  return useLinkFilter(KEY, ALL) ? <Leads /> : null;
}

/** Next.js needs a Suspense boundary around anything that reads the address bar. */
export function LeadsView() {
  return <Suspense><FromLink /></Suspense>;
}
