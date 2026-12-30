import { expect, it } from "vitest";
import { districtSpellings, stateClause } from "../../../src/modules/leads/placeFilter/placeFilter";

it("finds a district under its older names too", () => {
  expect(districtSpellings(["Ahilyanagar"])).toEqual(["Ahilyanagar", "Ahmednagar", "Ahmadnagar"]);
  expect(districtSpellings(["PATNA", " "])).toEqual(["Patna"]);
  expect(districtSpellings([])).toEqual([]);
});

it("matches a state by name, short name, or a district when the state is missing", () => {
  expect(stateClause("Maharashtra")).toMatch(/^state\.in\.\("Maharashtra","Mh"\),and\(state\.is\.null,district\.in\.\(.*"Pune".*\)\)$/);
  expect(stateClause("Bihar")).toBe('state.in.("Bihar")');
});
