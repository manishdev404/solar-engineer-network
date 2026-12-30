"use client";
import { type Kit, KIT_LIMIT, kitCost, kitSchema } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { Loading } from "@/components/Loading/Loading";
import { api } from "@/lib/api/api";
import { rupees } from "@/lib/format/format";
import { parseForm } from "@/lib/parseForm/parseForm";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";
import { useLoad } from "@/lib/useLoad/useLoad";

/** What every new partner gets. The prices are for our own team only. */
export function KitView() {
  const { data, error, reload } = useLoad("kit", api.kit);
  const [edited, setEdited, clear] = useKept<Kit | null>("kit.edits", null);
  const { busy, error: problem, run } = useAction("kit.save");
  if (!data) return <Loading error={error} />;
  const kit = edited ?? data;
  const setItem = (at: number, change: Partial<Kit["items"][number]>) => setEdited({ ...kit, items: kit.items.map((item, i) => (i === at ? { ...item, ...change } : item)) });
  return (
    <>
      <h1>Joining kit</h1>
      <p className="muted">Every company that registers gets this kit, and the welcome email names what is in it. The prices are only for our team: no email shows them.
        The kit counts towards Rs 1,000 per engineer and Rs 1,00,000 in total.</p>
      <form className="card" onSubmit={(event) => {
        event.preventDefault();
        void run(async () => { await api.saveKit(parseForm(kitSchema, kit)); await reload(); clear(); });
      }}>
        {kit.items.map((item, i) => (
          <div className="row" key={i}>
            <label>Gift<input required minLength={2} maxLength={60} value={item.name} onChange={(e) => setItem(i, { name: e.target.value })} /></label>
            <label>Price in Rs<input type="number" required min={0} max={KIT_LIMIT} step={1} value={item.price} onChange={(e) => setItem(i, { price: Number(e.target.value) })} /></label>
            <button type="button" aria-label={`Remove ${item.name}`} onClick={() => setEdited({ ...kit, items: kit.items.filter((_, at) => at !== i) })}>Remove</button>
          </div>
        ))}
        <button type="button" onClick={() => setEdited({ ...kit, items: [...kit.items, { name: "", price: 0 }] })}>Add a gift</button>
        <label>Delivery in Rs<input type="number" required min={0} max={KIT_LIMIT} step={1} value={kit.delivery} onChange={(e) => setEdited({ ...kit, delivery: Number(e.target.value) })} /></label>
        <p className={kitCost(kit) > KIT_LIMIT ? "error" : undefined}><strong>{rupees(kitCost(kit))}</strong> for one partner (limit {rupees(KIT_LIMIT)})</p>
        <div className="row">
          <button className="primary" disabled={busy || !edited}>Save</button>
          {edited && <button type="button" disabled={busy} onClick={clear}>Undo my changes</button>}
        </div>
        <p className="muted">A change is for partners who register from now on.</p>
        <ErrorText>{problem ?? error}</ErrorText>
      </form>
    </>
  );
}
