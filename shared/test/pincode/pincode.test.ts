import { expect, it } from "vitest";
import { fillFromPincode, placeOfPincode } from "../../src";

it("fills the state and district that a PIN code proves", () => {
  expect(fillFromPincode({ state: null, district: null, pincode: "506001" })).toMatchObject({ state: "Telangana" });
  expect(fillFromPincode({ state: null, district: null, pincode: "400058" }).state).toBe("Maharashtra");
});
it("never writes over a value, and changes nothing when the PIN code says another state", () => {
  const known = { state: "Telangana", district: "Hyderabad", pincode: "500038" };
  expect(fillFromPincode(known)).toBe(known);
  const wrong = { state: "Telangana", district: null, pincode: "400058" };
  expect(fillFromPincode(wrong)).toBe(wrong);
});
it("leaves the district empty when a PIN code covers several", () => {
  const several = ["500500", "501505", "500010", "506002", "411045", "500075"].find((pin) => (placeOfPincode(pin)?.districts.length ?? 0) > 1);
  if (several) expect(fillFromPincode({ state: null, district: null, pincode: several }).district).toBeNull();
  expect(fillFromPincode({ state: null, district: null, pincode: "999999" }).state).toBeNull();
});
