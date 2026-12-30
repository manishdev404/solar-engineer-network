"use client";
import { Suspense, useCallback } from "react";
import { DelayedInput } from "@/components/DelayedInput/DelayedInput";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { Pages } from "@/components/Pages/Pages";
import { PlaceSelect } from "@/components/PlaceSelect/PlaceSelect";
import { api } from "@/lib/api/api";
import { completePincode, type Place } from "@/lib/places/places";
import { useKept } from "@/lib/useKept/useKept";
import { useLinkFilter } from "@/lib/useLinkFilter/useLinkFilter";
import { useLoad } from "@/lib/useLoad/useLoad";
import { usePages } from "@/lib/usePages/usePages";
import { FailureTable } from "../FailureTable/FailureTable";
import { LookAgain } from "../LookAgain/LookAgain";

const KEY = "failures.filter";
const ALL = { state: "", district: "", pincode: "", search: "", datasetId: "", runId: "" };

/** The companies that are still incomplete after the list, the map, their website and the web, with everything we do have. */
function Failures() {
  const [kept, setKept, clear] = useKept(KEY, ALL);
  const setSearch = useCallback((search: string) => setKept((old) => ({ ...old, search })), [setKept]);
  const setPlace = (place: Place) => setKept((old) => ({ ...old, ...place }));
  const filter = { ...kept, pincode: completePincode(kept.pincode) };
  const key = JSON.stringify(filter);
  const pages = usePages("failures", key);
  const { page, size } = pages;
  const { data, error } = useLoad(`failures${key}:${page}/${size}`, () => api.failures({ ...filter, page, size }));
  return (
    <>
      <h1>Failure list {data && `(${data.total})`}</h1>
      <p className="muted">The list, the map, the company&apos;s website and the web did not give all details of these companies. This is what we have.
        A company moves to Leads by itself as soon as nothing is missing.</p>
      <div className="row filters">
        <DelayedInput label="Search" placeholder="Name, phone, email" value={kept.search} onChange={setSearch} /><PlaceSelect value={kept} onChange={setPlace} />
        {Object.values(kept).some(Boolean) && <button onClick={clear}>Clear filters</button>}
      </div>
      {(kept.datasetId || kept.runId) && <p className="muted">Only the companies of one {kept.datasetId ? "list" : "run"} are shown.</p>}
      <LookAgain filter={filter} waiting={data?.total ?? 0} />
      <ErrorText>{error}</ErrorText>
      {data && <Pages pages={pages} page={data.page} total={data.total}><FailureTable leads={data.rows} /></Pages>}
    </>
  );
}

function FromLink() {
  return useLinkFilter(KEY, ALL) ? <Failures /> : null;
}

/** Next.js needs a Suspense boundary around anything that reads the address bar. */
export function FailuresView() {
  return <Suspense><FromLink /></Suspense>;
}
