import { describe, expect, it } from "vitest";
import {
  amountsToName, buildMessage, countGroups, greetingName, memberGroup, moneyIn, nextStep, oneForEach, regionalOf, type Template, templateProblems, versionProblems, withoutFrame,
} from "../../src";

const text = (over: Partial<Template> = {}): Template => ({
  language: "en", kind: "first", subject: "Join our network", body: "You install rooftop systems in Warangal.", ...over,
});
const set = [text(), text({ language: "te" })];

describe("rules for texts", () => {
  const problems = (body: string, allowed: number[] = []) => versionProblems({ subject: "Hello", body }, allowed);
  it("accepts a plain email", () => expect(problems("We are a network of solar engineers. Joining is free, with a joining kit and training.")).toEqual([]));
  it.each([
    ["Register at www.example.com", "link"], ["Dear [name], join", "gap"], ["Your trust score is high", "score"], ["We guarantee work every month", "promise"],
    ["Earn up to 5 times more", "promise"], ["Hurry, only 5 seats", "urgency"], ["We are approved by the government", "government"],
    ["You get a kit worth Rs 954", "Rs 954"], ["It is worth 954 rupees", "Rs 954"],
  ])("refuses %s", (body, reason) => expect(problems(body).join()).toContain(reason));
  it("lets a text say that the company is on a state's list", () => expect(problems("You are on the TSREDCO list of suppliers.")).toEqual([]));
  it("reads amounts in every way they are written", () => {
    expect(moneyIn("₹1,000 and Rs. 40, 25/- and రూ. 30, रु ५०")).toEqual(expect.arrayContaining([1000, 40, 25, 30, 50]));
    expect(moneyIn("We have 40 engineers in 12 districts since 2015")).toEqual([]);
  });
  it("allows a paid extra, but never the price of the kit", () => {
    const allowed = amountsToName([{ kind: "joining_kit", amount: 954 }, { kind: "referral_bonus", amount: 40 }, { kind: "training", amount: 0 }]);
    expect(allowed).toEqual([40]);
    expect(problems("You get Rs 40 for a referral", allowed)).toEqual([]);
  });
  it("needs the first message in both languages", () => {
    expect(templateProblems(set, ["en", "te"], [])).toEqual([]);
    expect(templateProblems(set.slice(1), ["en", "te"], [])).toHaveLength(1);
    expect(templateProblems([text({ body: "x".repeat(2800) }), ...set.slice(1)], ["en", "te"], []).join()).toContain("2700");
  });
  it("takes out a greeting and a signature that the model added", () => {
    expect(withoutFrame("Hello Surya Solar,\n\nWe like your work.\n\nBest regards,\nTest ABC team")).toBe("We like your work.");
    expect(withoutFrame("Hello again! Joining is free.")).toBe("Joining is free.");
    expect(withoutFrame("Hi-tech panels need care.\nSo do teams.")).toBe("Hi-tech panels need care.\nSo do teams.");
  });
});

describe("the finished message", () => {
  it("writes names as a person would", () => {
    expect(["M/s. KAKATIYA ENERGIES", "M/s SVS ENERGY PVT. LTD. (test copy)", "Avghni Renewable Energy Systems India Pvt. Ltd.", "Four Solar LLP", "Ltd"].map(greetingName))
      .toEqual(["Kakatiya Energies", "SVS Energy", "Avghni Renewable Energy Systems India", "Four Solar", "Ltd"]);
  });
  it("has the name, the link, the source, the test notice and the way out", () => {
    const { email, subject } = buildMessage(text(), { name: "M/s. A$& SOLAR", link: "https://x.in/register/1", found: "TSREDCO list" });
    expect(subject).toBe("Join our network");
    expect(email).toMatch(/^Hello A\$& Solar,\n\nYou install/);
    for (const part of ["https://x.in/register/1", "TSREDCO list", "not a real company", "STOP"]) expect(email).toContain(part);
  });
  it("leaves the source out when there is none", () => expect(buildMessage(text(), { name: "A", link: "l", found: null }).email).not.toContain("We found"));
});

it("puts every company in exactly one group", () => {
  const state = (status: string, response: string | null = null, optedOut = false, closedAs: string | null = null) => ({ status, response, optedOut, closedAs });
  const cases = [
    [state("pending"), "not_sent"], [state("held"), "prepared"], [state("sent"), "waiting"], [state("ignored"), "waiting"], [state("sent", "question"), "undecided"], [state("opened", "undecided"), "undecided"], [state("sent", "unclear"), "undecided"],
    [state("opened"), "interested"], [state("sent", "interested"), "interested"], [state("joined"), "joined"], [state("sent", null, false, "success"), "joined"],
    [state("opened", "not_interested"), "declined"], [state("joined", null, true), "declined"], [state("opted_out"), "declined"],
  ] as const;
  for (const [member, group] of cases) expect(memberGroup(member)).toBe(group);
  const counts = countGroups(cases.map(([member]) => member));
  expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(cases.length);
});

it("counts a company and its test copy as one, by where the copy stands", () => {
  const all = [{ id: "real", copy_of: null }, { id: "copy", copy_of: "real" }, { id: "alone", copy_of: null }];
  expect(oneForEach(all, (one) => one).map(({ id }) => id)).toEqual(["copy", "alone"]);
});

it("says what comes next only from what was said until now", () => {
  const [ours, reply] = [{ direction: "out" as const, response: null }, (response: "interested" | "question" | "undecided" | "unclear" | "not_interested" | null) => ({ direction: "in" as const, response })];
  const step = (sent: (typeof ours | ReturnType<typeof reply>)[], group: Parameters<typeof nextStep>[0]["group"] = "waiting", wasSent = true) => nextStep({ group, wasSent, sent });
  expect(step([], "not_sent", false)).toBe("not_sent");
  expect(step([])).toBe("remind");
  expect(step([ours])).toBe("remind");
  expect(step([ours, ours])).toBe("waiting");
  for (const response of ["interested", "question", "undecided", "unclear"] as const) expect(step([ours, reply(response)])).toBe("answer");
  expect(step([ours, reply(null)])).toBe("reading");
  expect(step([ours, reply("not_interested")])).toBe("closed");
  expect(step([ours, reply("question"), ours])).toBe("waiting");
  expect(step([ours, reply("question"), ours, reply("interested")])).toBe("answer");
  expect(step([ours, reply("interested")], "joined")).toBe("closed");
  expect(step([ours], "declined")).toBe("closed");
});

it("writes in the language of most companies", () => {
  expect(regionalOf(["Telangana", "Maharashtra", "Telangana"])).toBe("te");
  expect(regionalOf(["Gujarat", null])).toBe("hi");
});
