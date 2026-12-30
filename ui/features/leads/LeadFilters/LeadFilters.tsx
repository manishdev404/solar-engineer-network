"use client";
import { RESPONSE_LABELS, RESPONSES } from "@testabc/shared";
import { useCallback } from "react";
import { DelayedInput } from "@/components/DelayedInput/DelayedInput";
import { PlaceSelect } from "@/components/PlaceSelect/PlaceSelect";
import { api, type LeadSearch } from "@/lib/api/api";
import { useLoad } from "@/lib/useLoad/useLoad";

/** `onChange` gets only what has changed. */
export function LeadFilters({ filter, onChange }: { filter: LeadSearch; onChange: (change: Partial<LeadSearch>) => void }) {
  const runs = useLoad("runs", api.runs);
  const datasets = useLoad("datasets", api.datasets);
  const setSearch = useCallback((search: string) => onChange({ search }), [onChange]);
  const setPhone = useCallback((phone: string) => onChange({ phone }), [onChange]);
  const setAddress = useCallback((address: string) => onChange({ address }), [onChange]);
  return (
    <div className="row filters">
      <DelayedInput label="Search" placeholder="Name, email, GSTIN…" value={filter.search} onChange={setSearch} />
      <DelayedInput label="Mobile number" placeholder="98480…" numeric value={filter.phone} onChange={setPhone} />
      <PlaceSelect value={filter} onChange={onChange} />
      <DelayedInput label="Address" placeholder="Street or area" value={filter.address} onChange={setAddress} />
      <label>Verdict
        <select value={filter.verdict} onChange={(e) => onChange({ verdict: e.target.value })}>
          <option value="">All</option><option value="strong">Strong</option><option value="moderate">Moderate</option>
          <option value="needs_review">Needs review</option><option value="not_enough_evidence">Not enough evidence</option>
        </select>
      </label>
      <label>Answer
        <select value={filter.response} onChange={(e) => onChange({ response: e.target.value })}>
          <option value="">All</option><option value="waiting">Pending, no reply yet</option>
          {RESPONSES.map((response) => <option key={response} value={response}>{RESPONSE_LABELS[response]}</option>)}
        </select>
      </label>
      <label>Government list
        <select value={filter.datasetId} onChange={(e) => onChange({ datasetId: e.target.value })}>
          <option value="">All</option>{datasets.data?.map((dataset) => <option key={dataset.id} value={dataset.id}>{dataset.name}</option>)}
        </select>
      </label>
      <label>Run
        <select value={filter.runId} onChange={(e) => onChange({ runId: e.target.value })}>
          <option value="">All</option>
          {filter.runId && !runs.data?.some((run) => run.id === filter.runId) && <option value={filter.runId}>This run</option>}
          {runs.data?.map((run) => <option key={run.id} value={run.id}>{run.goal.slice(0, 60)}</option>)}
        </select>
      </label>
    </div>
  );
}
