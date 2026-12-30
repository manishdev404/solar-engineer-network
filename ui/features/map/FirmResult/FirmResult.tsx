"use client";
import { MAP_CREDIT, MAX_MAP_SAVE, pageOf } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { Pages } from "@/components/Pages/Pages";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";
import { useKept, useKeptInMemory } from "@/lib/useKept/useKept";
import { useOpenPage } from "@/lib/useOpenPage/useOpenPage";
import { usePages } from "@/lib/usePages/usePages";
import { FirmTable, isSaved } from "../FirmTable/FirmTable";
import type { Firm, FoundFirms } from "../findFirms/findFirms";

const FILTERS = { isNew: "Only new", phone: "With phone", email: "With email", website: "With website" } as const;
type FilterName = keyof typeof FILTERS;
const names = Object.keys(FILTERS) as FilterName[];
const OFF: Record<FilterName, boolean> = { isNew: false, phone: false, email: false, website: false };
const has = (firm: Firm, name: FilterName) => (name === "isNew" ? !firm.known : Boolean(firm.business[name]));

/** What the map has in one place. A person chooses, and only then something is saved. */
export function FirmResult({ found: { search, firms } }: { found: FoundFirms }) {
  const openPage = useOpenPage();
  const [filter, setFilter] = useKept("map.filter", OFF);
  // Only what the person changed. New companies are ticked, and one that we may have already is not.
  const [changed, setChanged] = useKeptInMemory<Record<string, boolean>>("map.ticks", {});
  const { busy, error, run } = useAction("map.save");
  const tick = (some: Firm[], ticked: boolean) => setChanged((old) => ({ ...old, ...Object.fromEntries(some.map((firm) => [firm.placeId, ticked])) }));
  const isTicked = (firm: Firm) => !isSaved(firm) && (changed[firm.placeId] ?? !firm.known);

  const shown = firms.filter((firm) => names.every((name) => !filter[name] || has(firm, name)));
  const pages = usePages("map", JSON.stringify([search, filter]));
  const page = pageOf(shown, pages);
  // What a filter hides is never saved.
  const chosen = shown.filter(isTicked);
  const save = () => void run(async () => {
    const { runId } = await api.saveFromMap({ ...search, placeIds: chosen.map((firm) => firm.placeId) });
    tick(chosen, false);
    openPage(`/runs/${runId}`);
  });
  return (
    <>
      <h2>{[search.pincode, search.district, search.state].filter(Boolean).join(", ")}: {firms.length} solar {firms.length === 1 ? "company" : "companies"}, {firms.filter((firm) => !firm.known).length} new</h2>
      <div className="row">
        {names.map((name) => (
          <label key={name}><input type="checkbox" checked={filter[name]} onChange={(e) => setFilter((old) => ({ ...old, [name]: e.target.checked }))} /> {FILTERS[name]}</label>
        ))}
        <button className="primary" disabled={busy || chosen.length === 0 || chosen.length > MAX_MAP_SAVE} onClick={save}>{busy ? "Starting…" : `Save ${chosen.length}`}</button>
      </div>
      <p className="muted">Save stores the chosen companies of all pages, looks for what they miss on their website and the web, which uses AI credit, and scores them.
        Complete ones move to Leads, the others to the Failure list.</p>
      <ErrorText>{error}</ErrorText>
      <Pages pages={pages} page={page.page} total={page.total}><FirmTable firms={page.rows} all={shown} isTicked={isTicked} onTick={tick} /></Pages>
      <p className="muted">Data: {MAP_CREDIT}</p>
    </>
  );
}
