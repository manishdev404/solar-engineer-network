"use client";
import { BRAND, pageOf } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { Pages } from "@/components/Pages/Pages";
import { PlaceSelect } from "@/components/PlaceSelect/PlaceSelect";
import { api } from "@/lib/api/api";
import { districtsOf, type Place } from "@/lib/places/places";
import { useKept } from "@/lib/useKept/useKept";
import { useLoad } from "@/lib/useLoad/useLoad";
import { usePages } from "@/lib/usePages/usePages";
import { EarnPoints } from "../EarnPoints/EarnPoints";

export function LeaderboardView() {
  const [place, setPlace] = useKept<Place>("leaderboard.place", { state: "", district: "", pincode: "" });
  const { state, district } = place;
  const { data, error } = useLoad(`leaderboard:${state}/${district}`, () =>
    api.leaderboard(district ? [district] : state ? [...districtsOf(state)] : []));
  const pages = usePages("leaderboard", `${state}/${district}`);
  const shown = pageOf(data ?? [], pages);
  return (
    <>
      <h1>Leaderboard</h1>
      <p className="muted">{BRAND.notice}</p>
      <EarnPoints />
      <div className="row filters"><PlaceSelect value={place} onChange={setPlace} /></div>
      <p className="muted">Positions are within each district. A PIN code shows its whole district.</p>
      <ErrorText>{error}</ErrorText>
      {data && <Pages pages={pages} page={shown.page} total={shown.total}><div className="scroll"><table>
        <thead><tr><th>Position</th><th>Name</th><th>District</th><th>Points</th><th>Benefit</th></tr></thead>
        <tbody>
          {shown.rows.map((row, i) => (
            <tr key={i}><td>{row.position}</td><td>{row.display_name}</td><td>{row.district}</td><td>{row.points}</td><td>{row.benefit}</td></tr>
          ))}
          {shown.total === 0 && <tr><td colSpan={5} className="muted">Nobody has joined here yet.</td></tr>}
        </tbody>
      </table></div></Pages>}
    </>
  );
}
