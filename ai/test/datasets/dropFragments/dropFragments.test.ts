import { expect, it } from "vitest";
import { dropFragments } from "../../../src/datasets/dropFragments/dropFragments";
import { business } from "../../helpers/helpers";

const whole = business({ name: "Sri Sai Solar", phone: "7288888688, 7288888699", evidenceText: "Sri Sai Solar, Kalluru 507209.Khammam Dist. 7288888688 7288888699" });

it("drops the second half of an entry that was also read whole", () => {
  const half = business({ name: "Khammam Dist.", phone: "7288888699", evidenceText: "507209.Khammam Dist. 7288888699" });
  expect(dropFragments([half, whole])).toEqual([whole]);
});

it("keeps two real firms that share a phone, and a half that nothing else covers", () => {
  const sister = business({ name: "Sai Pumps", phone: "7288888688", evidenceText: "Sai Pumps 7288888688" });
  const alone = business({ name: "Khammam Dist.", phone: "9000000001", evidenceText: "Khammam Dist. 9000000001" });
  expect(dropFragments([whole, sister, alone])).toHaveLength(3);
});

it("drops a name that was cut in the middle, and the contact person of a firm", () => {
  const firm = business({ name: "M/s. Sirius Solar Energy Systems Pvt. Ltd.", phone: "9705922258", evidenceText: "Sirius Solar Energy Systems Pvt. Ltd. Cont. Person: M. Hemanth 9705922258" });
  const cut = business({ name: "M/s. Sirius Solar Energy", evidenceText: "M/s. Sirius Solar Energy" });
  const person = business({ name: "M. Hemanth", phone: "9705922258", evidenceText: `M. Hemanth 9705922258 ${"Tel/Mobile E-mail ID ".repeat(9)}` });
  expect(dropFragments([cut, firm, person])).toEqual([firm]);
  // With its own phone it is another firm.
  expect(dropFragments([{ ...cut, phone: "9000000001" }, firm])).toHaveLength(2);
});

it("drops the first lines of an entry that was also read whole, but not another contract of the firm", () => {
  const firm = business({ name: "Sree Sai Electronics", phone: "9490160234", evidenceText: "42 M/s. Sree Sai Electronics, # Survey No 262 9490160234" });
  const start = business({ name: "M/s. Sree Sai Electronics, #", evidenceText: "42 M/s. Sree Sai Electronics, #" });
  expect(dropFragments([start, firm])).toEqual([firm]);
  const other = business({ name: "M/s. Sree Sai Electronics", evidenceText: "57 M/s. Sree Sai Electronics 10 kW" });
  expect(dropFragments([other, firm])).toHaveLength(2);
});
