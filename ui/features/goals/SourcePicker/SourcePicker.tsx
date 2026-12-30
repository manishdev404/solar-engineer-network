"use client";
import { type GoalSources, hasSources } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { KeptDetails } from "@/components/KeptDetails/KeptDetails";
import { api } from "@/lib/api/api";
import type { GoalSource } from "@/lib/types/types";
import { useLoad } from "@/lib/useLoad/useLoad";
import { AudienceBoxes } from "../AudienceBoxes/AudienceBoxes";
import styles from "./SourcePicker.module.css";

function Preview({ sources }: { sources: GoalSources }) {
  const { data, error } = useLoad(`goal.audience:${JSON.stringify(sources)}`, () => api.goalAudience(sources));
  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p className="muted">Counting…</p>;
  return (
    <>
      <AudienceBoxes audience={data} chosenLabel="Ready to invite" name={JSON.stringify(sources)} load={() => api.behindSources(sources)} />
      {data.classes.chosen === 0 && <p className="muted">No company of this choice is ready. Complete the missing data on the Failure list first, or choose another list.</p>}
    </>
  );
}

const toggle = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id]);

/** "Search everywhere", or the companies of finished lists and map extractions. */
export function SourcePicker({ sources, onChange }: { sources: GoalSources; onChange: (sources: GoalSources) => void }) {
  const { data, error } = useLoad("goal.sources", api.goalSources);
  const chosen = hasSources(sources);
  const all = [...(data?.lists ?? []), ...(data?.maps ?? [])];
  const names = all.filter(({ id }) => sources.datasetIds.includes(id) || sources.runIds.includes(id)).map(({ name }) => name);
  const boxes = (title: string, items: GoalSource[], field: "datasetIds" | "runIds") => items.length > 0 && (
    <>
      <h2>{title}</h2>
      <div className={styles.list}>{items.map(({ id, name, companies }) => (
        <label key={id}>
          <input type="checkbox" checked={sources[field].includes(id)} onChange={() => onChange({ ...sources, [field]: toggle(sources[field], id) })} />
          <span>{name}</span><small className="muted">{companies} {companies === 1 ? "company" : "companies"}</small>
        </label>
      ))}</div>
    </>
  );
  return (
    <div className={`card ${styles.picker}`}>
      <strong>Which companies?</strong>
      <label><input type="radio" name="where" checked={!chosen} onChange={() => onChange({ datasetIds: [], runIds: [] })} /> Search everywhere. Our database comes first, and what is missing is fetched</label>
      <KeptDetails name="goal.sources" title={chosen ? `Only from: ${names.join(", ") || "…"}` : "Or only from finished data and map extractions"} startOpen={chosen}>
        <ErrorText>{error}</ErrorText>
        {data && all.length === 0 && <p className="muted">There is no finished extraction with companies yet.</p>}
        {boxes("Lists", data?.lists ?? [], "datasetIds")}
        {boxes("Map extractions", data?.maps ?? [], "runIds")}
      </KeptDetails>
      {chosen && <Preview sources={sources} />}
    </div>
  );
}
