import { expect, it } from "vitest";
import { type Known, matchByContact, matchByName } from "../../../../src/tools/overture/matchPlace/matchPlace";
import { placeRecord } from "../../../../src/tools/overture/placeRecord/placeRecord";
import { mapPlace } from "../../../helpers/helpers";

const lead = (over: Partial<Known> = {}): Known => ({
  name: "M/s Surya Kiran Solar Pvt Ltd", phone: null, email: null, website: null, address: null, district: null, pincode: null, ...over,
});

it("matches a shared phone, email or website only when the name fits too", () => {
  const place = mapPlace({ name: "Surya Kiran Solar", phones: ["+91 90000 00001"], emails: ["Info@Surya.in"], websites: ["http://www.surya.in/home"] });
  expect(matchByContact(lead({ phone: "9000000001" }), [place])?.because).toBe("the same phone number");
  expect(matchByContact(lead({ email: "info@surya.in" }), [place])?.because).toBe("the same email");
  expect(matchByContact(lead({ website: "https://surya.in/" }), [place])?.because).toBe("the same website");
  expect(matchByContact(lead({ name: "Tejas Rooftop", phone: "9000000001" }), [place])).toBeNull();
});

it("ignores a call centre number that stands at many companies", () => {
  const many = ["Asha", "Usha", "Nisha", "Disha", "Varsha", "Surya Kiran Solar"].map((name) => mapPlace({ name, phones: ["+918069831907"] }));
  expect(matchByContact(lead({ phone: "8069831907" }), many)).toBeNull();
});

it("matches a name only in the same place, and takes the place with the most details", () => {
  const here = mapPlace({ id: "here", name: "Surya Kiran Solar", postcode: "506001" });
  const better = mapPlace({ id: "better", name: "Surya Kiran Solar", postcode: "506001", phones: ["+919000000001"] });
  const away = mapPlace({ id: "away", name: "Surya Kiran Solar", postcode: "500038", locality: "Hyderabad" });
  expect(matchByName(lead({ pincode: "506001" }), [away, here, better])?.place.id).toBe("better");
  expect(matchByName(lead({ address: "Ameerpet, Hyderabad" }), [away, here])?.place.id).toBe("away");
  expect(matchByName(lead({ pincode: "411045", district: "Pune" }), [away])).toBeNull();
  expect(matchByName(lead(), [away])?.because).toContain("only company");
  expect(matchByName(lead(), [away, here])).toBeNull();
});

it("does not take a shop with the same name in another part of the district", () => {
  const shop = mapPlace({ id: "shop", name: "Shivam Enterprises", postcode: "500079", locality: "Hyderabad" });
  const twin = { ...shop, id: "twin", postcode: null };
  const known = { name: "Shivam Enterprises", address: "Hayathnagar, Hyderabad" };
  expect(matchByName(lead({ ...known, pincode: "501505" }), [shop])).toBeNull();
  expect(matchByName(lead(known), [shop])?.place.id).toBe("shop");
  expect(matchByName(lead(known), [shop, twin])).toBeNull();
});

it("needs the same PIN code when one name is longer than the other", () => {
  const place = mapPlace({ name: "Surya Kiran Solar Traders", postcode: "506001", locality: "Warangal" });
  expect(matchByName(lead({ pincode: "506001" }), [place])).not.toBeNull();
  expect(matchByName(lead({ pincode: "506002", address: "Warangal" }), [place])).toBeNull();
});

it("keeps everything the map says, and puts the number we know first", () => {
  const record = placeRecord(mapPlace({
    name: "Surya Kiran Solar", phones: ["+919000000002", "+919000000001"], websites: ["https://facebook.com/surya", "https://surya.in/"],
    socials: ["https://www.facebook.com/1"], address: "12, Main Rd", locality: "Hyderabad", postcode: "500038 ", confidence: 0.284, category: "solar_installation",
  }), { phone: "9000000001", email: null });
  expect(record).toMatchObject({
    phone: "+919000000001, +919000000002", website: "https://surya.in/", address: "12, Main Rd, Hyderabad, 500038", district: "Hyderabad", state: "Telangana", pincode: "500038", gstin: null, contract: null,
  });
  expect(record.metadata).toContain("Map confidence that it exists: 28%");
  expect(record.metadata).toContain("Social page: https://www.facebook.com/1");
  expect(record.sourceUrl).toMatch(/^https:\/\/explore\.overturemaps\.org\/\?feature=places\.place\./);
  expect(placeRecord(mapPlace({ name: "Bare" }))).toMatchObject({ phone: null, email: null, address: null, district: null, state: null, pincode: null });
});
