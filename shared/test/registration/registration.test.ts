import { expect, it } from "vitest";
import { REGISTRATION_LINK, registrationFormSchema } from "../../src/index";

const form = {
  companyName: "Surya Solar", kind: "company", fullName: "Asha Rao", displayName: "Asha", phone: "9000000001", email: "a@x.in", website: "", gstin: "",
  address: "1 Main Road", state: "Telangana", district: "Warangal", pincode: "506002", services: ["Rooftop"], engineers: null, years: null, areas: null, projects: null, capacity: null, certificates: null, shirtSize: "L", language: "en", consent: true,
};
const problems = (change: object) => registrationFormSchema.safeParse({ ...form, ...change }).error?.issues.map((issue) => issue.path[0]);

it("takes a complete form, and an empty optional field becomes null", () => {
  expect(registrationFormSchema.parse(form)).toMatchObject({ website: null, gstin: null });
});

it("refuses missing consent, a phone number as public name, and a PIN code of another state", () => {
  expect(problems({ consent: false })).toEqual(["consent"]);
  expect(problems({ displayName: "Asha 9000000001" })).toEqual(["displayName"]);
  expect(problems({ pincode: "411045" })).toEqual(["pincode"]);
  expect(problems({ kind: "unknown", services: [] })).toEqual(["kind", "services"]);
});

it("finds the private link in an email", () => {
  expect(REGISTRATION_LINK.exec("Here:\nhttp://localhost:3000/register/6f1c1f0e-8a43-4a52-9d6b-0b6f3f1d2c3a\n\nBye")?.[0]).toBe("http://localhost:3000/register/6f1c1f0e-8a43-4a52-9d6b-0b6f3f1d2c3a");
});
