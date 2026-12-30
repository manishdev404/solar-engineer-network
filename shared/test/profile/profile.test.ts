import { expect, it } from "vitest";
import { groupFacts, PROFILE, WEBSITE_LABELS } from "../../src/index";

it("groups what we know, in a fixed order, and hides nothing", () => {
  const groups = groupFacts("Colour of van: blue\nEmployees: 40\nCertificate: ISO 9001\nMap category: solar installation\na line without a label");
  expect([...groups.keys()]).toEqual(["Size and age", "Proof and registration", "On the map", "Other details"]);
  expect(groups.get("Size and age")).toEqual([{ label: "Employees", value: "40" }]);
  expect(groups.get("Other details")).toEqual([{ label: "Colour of van", value: "blue" }, { label: "", value: "a line without a label" }]);
  expect(groupFacts("").size).toBe(0);
});

it("asks a website for many facts, each label once and none about identity papers or banks", () => {
  const labels = Object.values(PROFILE).flat();
  expect(new Set(labels).size).toBe(labels.length);
  expect(WEBSITE_LABELS.length).toBeGreaterThanOrEqual(45);
  expect(labels.filter((label) => /aadhaar|\bpan\b|bank/i.test(label))).toEqual([]);
});
