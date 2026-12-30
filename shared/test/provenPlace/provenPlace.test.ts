import { expect, it } from "vitest";
import { provenPlace, realState } from "../../src";

const place = { address: null, district: null, state: null, pincode: null };

it("knows a real state from a word that only looks like one", () => {
  expect(["TELANGANA", "TS", "Telangana State", "tamil nadu", "Haryana"].map(realState))
    .toEqual(["Telangana", "Telangana", "Telangana", "Tamil Nadu", "Haryana"]);
  expect(["Unknown", "All India", "N/A", "-", "", null].map(realState)).toEqual([null, null, null, null, null, null]);
});

it("splits one list into the states of its entries", () => {
  const stateOf = (address: string, district: string | null = null) => provenPlace({ ...place, state: "Unknown", address, district }).state;
  expect(stateOf("Srinivasa Nagar (E), Ameerpet, Hyderabad - 500 038", "Hyderabad")).toBe("Telangana");
  expect(stateOf("Golf Course Extension Road, Sector 66, Gurgaon – 122102 Haryana")).toBe("Haryana");
  expect(stateOf("Raja Annamalaipuram, Chennai, Tamil Nadu, 60002", "Chennai")).toBe("Tamil Nadu");
  expect(stateOf("Yellandu X Road, Near II Town Police Station, Khammam", "Khammam")).toBe("Telangana");
  expect(stateOf("#51, Aruna Enclave, Trimulgherry, Sec'bad -15", "Secunderabad")).toBe("Telangana");
});

it("never guesses a state", () => {
  const stateOf = (address: string, district: string | null = null) => provenPlace({ ...place, address, district }).state;
  expect(stateOf("Prasanthi Nagar Industrial Estate, Kukatpally - 72")).toBeNull();
  expect(stateOf("12 Delhi Road, Meerut")).toBeNull();
  expect(stateOf("Station Road, Aurangabad", "Aurangabad")).toBeNull();
});

it("replaces a town with the district of the PIN code, and keeps a real district", () => {
  expect(provenPlace({ ...place, district: "Secunderabad", pincode: "500011" })).toMatchObject({ district: "Hyderabad", state: "Telangana" });
  expect(provenPlace({ ...place, district: "Nizambad", pincode: "503002" }).district).toBe("Nizamabad");
  expect(provenPlace({ ...place, district: "Hyderabad", pincode: "500070" }).district).toBe("Hyderabad");
  // This PIN code covers two districts, so it proves neither.
  expect(provenPlace({ ...place, district: "Secunderabad", pincode: "500010" }).district).toBe("Secunderabad");
});

it("keeps the state that a list gives when the PIN code says another one", () => {
  expect(provenPlace({ ...place, state: "Telangana", pincode: "400058" })).toMatchObject({ state: "Telangana", district: null });
});
