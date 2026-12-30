import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, expect, it, vi } from "vitest";
import { checkMailerReady, sendToTestInbox, testInbox } from "../../src/modules/campaigns/mailer/mailer";

const { settings, sendMail } = vi.hoisted(() => ({ settings: {} as Record<string, unknown>, sendMail: vi.fn() }));
vi.mock("nodemailer", () => ({ createTransport: () => ({ sendMail, close: vi.fn() }) }));
vi.mock("../../src/core/env/env", () => ({ loadEnv: () => settings }));

const READY = { SEND_TO_EMAILS: "me@example.com", ALLOWED_TEST_EMAILS: ["me@example.com", "other@example.com"], SMTP_URL: "smtps://u:p@mail.example.com", MAIL_FROM: "team@example.com" };
const mail = { about: "Surya Solar", subject: "Join us", text: "Write to real@company.in", messageId: "<1@x>" };
const root = fileURLToPath(new URL("../../..", import.meta.url));
beforeEach(() => { sendMail.mockReset(); Object.assign(settings, READY); });

it("sends to our own inbox, and the subject says that it is a test", async () => {
  await sendToTestInbox(mail);
  expect(sendMail).toHaveBeenCalledTimes(1);
  expect(sendMail.mock.calls[0]![0]).toMatchObject({ to: { address: "me@example.com" }, subject: "[TEST: Surya Solar] Join us", messageId: "<1@x>" });
  expect(sendMail.mock.calls[0]![0]).not.toHaveProperty("inReplyTo");
});

it("answers in the same thread, with \"Re:\" at the very start", async () => {
  await sendToTestInbox({ ...mail, subject: "Re: Join us", thread: ["<a@x>", "<b@x>"] });
  expect(sendMail.mock.calls[0]![0]).toMatchObject({ subject: "Re: [TEST: Surya Solar] Join us", inReplyTo: "<b@x>", references: ["<a@x>", "<b@x>"] });
});

it("ignores a recipient that a caller tries to add", async () => {
  await sendToTestInbox({ ...mail, to: "real@company.in", cc: "real@company.in", bcc: "real@company.in" } as typeof mail);
  const { text: _text, ...sent } = sendMail.mock.calls[0]![0] as Record<string, unknown>;
  expect(JSON.stringify(sent)).not.toContain("real@company.in");
  expect(sent).not.toHaveProperty("cc");
  expect(sent).not.toHaveProperty("bcc");
});

it("sends nothing when a setting is missing, or the inbox is not an allowed test address", async () => {
  for (const change of [{ SEND_TO_EMAILS: undefined }, { SMTP_URL: undefined }, { MAIL_FROM: undefined }, { ALLOWED_TEST_EMAILS: ["other@example.com"] }]) {
    Object.assign(settings, READY, change);
    expect(testInbox()).toBeNull();
    expect(checkMailerReady).toThrow("Emails are switched off");
    await expect(sendToTestInbox(mail)).rejects.toThrow("Emails are switched off");
  }
  expect(sendMail).not.toHaveBeenCalled();
});

it("has one place in the whole project that can send an email", () => {
  const code = ["shared", "backend", "ai", "ui"].flatMap((module) =>
    readdirSync(join(root, module), { recursive: true, withFileTypes: true })
      .filter((file) => file.isFile() && /\.tsx?$/.test(file.name) && !/node_modules|\.next|[\\/]test[\\/]/.test(join(file.parentPath, "/")))
      .map((file) => join(file.parentPath, file.name)));
  expect(code.length).toBeGreaterThan(150);
  const sends = /nodemailer|sendMail|createTransport|smtps?:\/\/|sendgrid|mailgun|postmark|resend\.com|mailto:/i;
  expect(code.filter((file) => sends.test(readFileSync(file, "utf8"))).map((file) => file.slice(root.length).replaceAll("\\", "/"))).toEqual(["backend/src/modules/campaigns/mailer/mailer.ts"]);
  for (const module of ["shared", "ai", "ui"]) expect(readFileSync(join(root, module, "package.json"), "utf8")).not.toMatch(/nodemailer|sendgrid|mailgun|postmark|"resend"/);
});
