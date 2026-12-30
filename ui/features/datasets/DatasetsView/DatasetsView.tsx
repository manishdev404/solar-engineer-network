"use client";
import { pageOf } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { KeptDetails } from "@/components/KeptDetails/KeptDetails";
import { Loading } from "@/components/Loading/Loading";
import { Pages } from "@/components/Pages/Pages";
import { api } from "@/lib/api/api";
import { useLoad } from "@/lib/useLoad/useLoad";
import { usePages } from "@/lib/usePages/usePages";
import { ADD_LIST, AddDatasetForm } from "../AddDatasetForm/AddDatasetForm";
import { isRunning } from "@/features/runs/isRunning/isRunning";
import { DatasetTable } from "../DatasetTable/DatasetTable";
import { useKeepFresh } from "../useKeepFresh/useKeepFresh";

/** The first tab: put a government list in, and every company in it comes out as a lead or on the failure list. */
export function DatasetsView() {
  const { data, error, reload } = useLoad("datasets", api.datasets);
  useKeepFresh(data?.some((dataset) => isRunning(dataset.last_run?.status)) ?? false, reload);
  const pages = usePages("datasets");
  const shown = pageOf(data ?? [], pages);
  return (
    <>
      <h1>Data extraction</h1>
      <p className="muted">Add a list of government contracts. The AI reads every entry and compares it with our companies. A company we know gets the entry attached.
        A new one is looked up on the map, on its own website and on the web. If all its details are found it goes to Leads, otherwise to the Failure list.</p>
      {data ? <ErrorText>{error}</ErrorText> : <Loading error={error} />}
      {data && <KeptDetails name={ADD_LIST} className="card" startOpen={data.length === 0} title={<strong>Add a list</strong>}><AddDatasetForm onAdded={reload} /></KeptDetails>}
      {data && data.length > 0 && <Pages pages={pages} page={shown.page} total={shown.total}><DatasetTable datasets={shown.rows} reload={reload} /></Pages>}
    </>
  );
}
