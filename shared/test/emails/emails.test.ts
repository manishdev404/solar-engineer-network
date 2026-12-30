import { expect, it } from "vitest";
import { emailProblems, isStop } from "../../src";

const body = "Hello Surya Solar, we saw that you do EPC work in Pune. If you are interested, please reply to this email.";
it("accepts a plain invitation and names every problem of a bad one", () => {
  expect(emailProblems({ subject: "Join our network", body })).toEqual([]);
  expect(emailProblems({ subject: "Earn Rs 5,000", body: "Dear [Name], see https://x.in" })).toHaveLength(4);
  expect(emailProblems({ subject: `Join us\n\n${body}`, body })).toHaveLength(1);
  expect(emailProblems({ subject: "Hello", body: `${body} Your trust score is high.` })).toHaveLength(1);
});
it("knows a request to stop, but not every sentence with that word", () => {
  for (const text of ["STOP", "stop.\nThanks", "Please unsubscribe me", "Stop sending these emails", "Please stop", "स्टॉप", "స్టాప్.", "Please don't send me emails.", "Do not contact us again"]) expect(isStop(text), text).toBe(true);
  for (const text of ["Stop by our office on Monday", "We never stop", "Yes", "Don't send the kit before Monday", "స్టాప్ వద్ద కలుద్దాం"]) expect(isStop(text), text).toBe(false);
});
