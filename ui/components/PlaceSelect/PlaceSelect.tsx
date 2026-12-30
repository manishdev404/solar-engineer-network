"use client";
import { useId } from "react";
import { ALL_STATES, completePincode, districtsOf, findPlace, pincodesOf, type Place } from "@/lib/places/places";

/** State, then its districts, then its PIN codes. Typing a PIN code first fills in the other two. */
export function PlaceSelect({ value, onChange, states, emptyText }: {
  value: Place; onChange: (place: Place) => void;
  /** Give this to allow only some states. One of them is then always chosen. */
  states?: readonly string[];
  /** What an empty choice means. Without it: "all", as in a filter. */
  emptyText?: string;
}) {
  const listId = useId();
  const { state, district, pincode } = value;
  const districts = state ? districtsOf(state) : [];
  const pincodes = state && district ? pincodesOf(state, district) : [];
  const found = completePincode(pincode) ? findPlace(pincode) : null;

  const typePincode = (text: string) => {
    const next = text.replace(/\D/g, "").slice(0, 6);
    const place = completePincode(next) ? findPlace(next) : null;
    if (!place || (states && !states.includes(place.state))) return onChange({ state, district, pincode: next });
    // Some PIN codes cover several districts. Then the person chooses, we do not guess.
    const only = place.districts.length === 1 ? place.districts[0] ?? "" : "";
    onChange({ state: place.state, district: place.districts.includes(district) ? district : only, pincode: next });
  };

  let hint = "";
  if (completePincode(pincode)) {
    if (!found) hint = "India Post does not list this PIN code.";
    else if (found.state !== state) hint = `This PIN code is in ${found.state}.`;
    else if (!district) hint = `This PIN code covers ${found.districts.join(", ")}.`;
  } else if (district && pincodes.length === 0) hint = "No PIN codes are listed for this new district.";

  return (
    <>
      <label>State
        <select value={state} onChange={(e) => onChange({ state: e.target.value, district: "", pincode: "" })}>
          {!states && <option value="">{emptyText ?? "All states"}</option>}
          {(states ?? ALL_STATES).map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label>District
        <select value={district} disabled={!state} onChange={(e) => onChange({ state, district: e.target.value, pincode: "" })}>
          <option value="">{state ? emptyText ?? "All districts" : "Choose a state first"}</option>
          {/* Some lists write a town or an old name here. It stays visible until a person changes it. */}
          {district && !districts.includes(district) && <option>{district}</option>}
          {districts.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label>PIN code
        <input inputMode="numeric" pattern="[1-9][0-9]{5}" title="6 digits" autoComplete="off" list={listId}
          placeholder={pincodes.length > 0 ? "Choose or type" : "Type 6 digits"} value={pincode}
          onChange={(e) => typePincode(e.target.value)} />
        <datalist id={listId}>{pincodes.map((pin) => <option key={pin} value={pin} />)}</datalist>
      </label>
      {hint && <span className="muted hint" role="status">{hint}</span>}
    </>
  );
}
