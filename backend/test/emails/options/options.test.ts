import { beforeEach, expect, it, vi } from "vitest";
import { chooseOption, listOptions, rewriteOption, writeOptions } from "../../../src/modules/emails/options/options";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const { tables, service } = vi.hoisted(() => ({ tables: {} as Tables, service: { askForEmail: vi.fn(), leadToEmail: vi.fn(), replaceDraft: vi.fn() } }));
vi.mock("../../../src/modules/emails/service/emails.service", () => service);
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  // The real upsert changes a row that is there already.
  const db = () => {
    const fake = fakeDb(tables);
    return { ...fake, from: (table: string) => {
      const chain = fake.from(table);
      return { ...chain, upsert: async (row: Record<string, unknown>) => {
        const old = tables[table]!.find((one) => one.language === row.language && one.number === row.number);
        if (old) Object.assign(old, row); else await chain.insert(row);
      } };
    } };
  };
  return { db, ...plainAnswers, audit: vi.fn() };
});

const lead = { id: "1", language: null as string | null, state: "Telangana", closed_as: null as string | null, emailed_at: null as string | null };
type Asked = [lead: unknown, purpose: string, options: { language: string; note: string | null }, more: { variant: number; oldDraft?: string }];
const answer = (_lead: unknown, _purpose: string, { language }: Asked[2], { variant }: Asked[3]) => Promise.resolve(language === "en"
  ? { subject: `S${variant}`, body: `English only ${variant}`, english: null } : { subject: `${language} S${variant}`, body: `${language} text ${variant}`, english: `S${variant}\n\nHello,\n\ntext ${variant}` });
const kept = () => tables.lead_email_options!.map(({ language, number, body }) => `${language}${number}: ${body}`).sort();
beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(tables, { businesses: [{ ...lead }], lead_email_options: [] });
  service.leadToEmail.mockImplementation(async () => tables.businesses![0]);
  service.askForEmail.mockImplementation(answer);
});

it("writes two emails in English and the same two in the language of the state", async () => {
  await writeOptions("1", "me");
  expect(kept()).toEqual(["en1: Hello,\n\ntext 1", "en2: Hello,\n\ntext 2", "te1: te text 1", "te2: te text 2"]);
  expect((await listOptions("1")).languages).toEqual(["en", "te"]);
  expect(service.askForEmail).toHaveBeenCalledTimes(2);
  expect(service.replaceDraft).not.toHaveBeenCalled();
});

it("takes the language the company has chosen before the one of its state", async () => {
  tables.businesses![0]!.language = "mr";
  expect((await listOptions("1")).languages).toEqual(["en", "mr"]);
  Object.assign(tables.businesses![0]!, { language: "en", state: "Madhya Pradesh" });
  expect((await listOptions("1")).languages).toEqual(["en", "hi"]);
});

it("still gives the English ones when the translation fails, and says so when nothing works", async () => {
  service.askForEmail.mockImplementation((...asked: Asked) => (asked[2].language === "en" ? answer(...asked) : Promise.reject(new Error("no translation"))));
  await writeOptions("1", "me");
  expect(kept()).toEqual(["en1: English only 1", "en2: English only 2"]);
  service.askForEmail.mockRejectedValue(new Error("The AI is not reachable"));
  await expect(writeOptions("1", "me")).rejects.toThrow("not reachable");
});

it("writes only the asked one again, from its old text and the suggestion", async () => {
  await writeOptions("1", "me");
  const te2 = tables.lead_email_options!.find((one) => one.language === "te" && one.number === 2)!;
  service.askForEmail.mockResolvedValue({ subject: "New", body: "new text", english: "New\n\nnew" });
  await rewriteOption("1", String(te2.id), "Make it shorter", "me");
  expect(service.askForEmail).toHaveBeenLastCalledWith(expect.anything(), "invite", { language: "te", note: "Make it shorter" }, { variant: 2, oldDraft: "S2\n\nHello,\n\ntext 2" });
  expect(kept()).toEqual(["en1: Hello,\n\ntext 1", "en2: Hello,\n\ntext 2", "te1: te text 1", "te2: new text"]);
});

it("makes the chosen one the draft, and only before the first email and for a lead", async () => {
  await writeOptions("1", "me");
  const id = String(tables.lead_email_options!.find((one) => one.language === "te" && one.number === 1)!.id);
  await chooseOption("1", id, "me");
  expect(service.replaceDraft).toHaveBeenCalledWith("1", { subject: "te S1", body: "te text 1", english: "S1\n\nHello,\n\ntext 1" }, "te", null);
  tables.businesses![0]!.emailed_at = "2026-12-30";
  await expect(chooseOption("1", id, "me")).rejects.toThrow("sent already");
  Object.assign(tables.businesses![0]!, { emailed_at: null, closed_as: "success" });
  await expect(writeOptions("1", "me")).rejects.toThrow("partner already");
  expect(service.replaceDraft).toHaveBeenCalledTimes(1);
});
