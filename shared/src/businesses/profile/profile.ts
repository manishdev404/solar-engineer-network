/**
 * What we would like to know about a company beside its main fields. The AI looks for these in its own website,
 * and the company page shows them in these groups. They are kept in `metadata`, one "Label: value" on each line.
 */
export const PROFILE = {
  "Size and age": ["Founded", "Years in business", "Company size", "Employees", "Engineers and technicians", "Turnover", "Offices", "Head office", "Branches", "Parent company"],
  People: ["Contact person", "Directors", "Founder", "Sales contact", "Service contact"],
  "What it does": ["Company type", "Products", "Brands", "Customer types", "Areas served", "Rooftop solar", "Solar pumps", "Solar water heaters", "Batteries and storage", "EV charging", "Maintenance", "Warranty", "Loans or EMI", "Subsidy help", "Delivery time"],
  "Work done": ["Capacity installed", "Projects completed", "Largest project", "Customers served", "Clients", "Government projects"],
  "Proof and registration": ["Registration No", "Class", "CIN", "Udyam No", "Licence", "Valid until", "Certificates", "Awards", "Empanelled with", "Memberships"],
  "Customer satisfaction": ["Customer rating", "Number of reviews", "Customer reviews", "Complaints contact"],
  "Other contacts": ["Other phone", "Other email", "Other website", "Other address", "Listed phone", "Listed email", "WhatsApp", "Office hours", "Languages", "Social page", "Other web page"],
  "On the map": ["Map category", "Map confidence that it exists", "Map data given by"],
} as const;
export type ProfileGroup = keyof typeof PROFILE | "Other details";
export interface Fact { label: string; value: string }

/** What a website can tell. The other groups come from the list and the map. */
export const WEBSITE_LABELS: readonly string[] = Object.entries(PROFILE).flatMap(([group, labels]) => (group === "On the map" ? [] : labels))
  .filter((label) => !/^(Other|Listed) /.test(label));

const squash = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").replace(/s$/, "");
const GROUP_OF = new Map(Object.entries(PROFILE).flatMap(([group, labels]) => labels.map((label) => [squash(label), group as ProfileGroup] as const)));

/** The lines of `metadata` in groups. A label that is not in the list above goes to "Other details", so nothing is hidden. */
export function groupFacts(metadata: string): Map<ProfileGroup, Fact[]> {
  const groups = new Map<ProfileGroup, Fact[]>();
  for (const line of metadata.split("\n").filter(Boolean)) {
    const [, label = "", value = line] = /^([^:]{1,60}):\s+(.+)$/.exec(line) ?? [];
    const group = GROUP_OF.get(squash(label)) ?? "Other details";
    groups.set(group, [...(groups.get(group) ?? []), { label, value }]);
  }
  const order: ProfileGroup[] = [...(Object.keys(PROFILE) as (keyof typeof PROFILE)[]), "Other details"];
  return new Map(order.flatMap((group) => { const facts = groups.get(group); return facts ? [[group, facts] as const] : []; }));
}
