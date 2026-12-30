"use client";
import { isSameDistrict } from "@testabc/shared";
import { useState } from "react";
import { ALL_STATES, districtsOf } from "@/lib/places/places";
import type { JoinText } from "../joinText/joinText";

/** The state narrows the list of districts. */
export function DistrictFields({ text, start }: { text: JoinText; start?: { state: string | null; district: string | null } }) {
  const [state, setState] = useState(ALL_STATES.find((name) => name === start?.state) ?? "");
  // Lists spell some districts differently. One that is not known stays open for the person to choose.
  const known = start?.district && state === start.state ? districtsOf(state).find((name) => isSameDistrict(name, start.district!)) : undefined;
  return (
    <>
      <label>{text.state}
        <select name="state" required value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">{text.choose}</option>
          {ALL_STATES.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label>{text.district}
        <select key={state} name="district" required disabled={!state} defaultValue={known ?? ""}>
          <option value="">{text.choose}</option>
          {state && districtsOf(state).map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
    </>
  );
}
