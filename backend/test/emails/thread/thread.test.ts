import { expect, it } from "vitest";
import { threadIds, threadSubject } from "../../../src/modules/emails/thread/thread";

const NAME = "Surya Solar (test copy)";
const said = (direction: string, hour: number, subject: string, message_id: string | null = `<${hour}@x>`) => ({ direction, subject, message_id, sent_at: `2026-12-30T0${hour}:00:00Z` });

it("keeps the subject of the conversation, with one Re: and without our test mark", () => {
  expect(threadSubject([], NAME)).toBeNull();
  expect(threadSubject([said("out", 1, "Join us")], NAME)).toBe("Re: Join us");
  expect(threadSubject([said("in", 2, `Re: Re: [TEST: ${NAME}] Join us`), said("out", 1, "Join us")], NAME)).toBe("Re: Join us");
  expect(threadSubject([said("out", 1, "Join us"), said("out", 3, "Re: Join us")], NAME)).toBe("Re: Join us");
  expect(threadSubject([said("out", 1, "మా నెట్‌వర్క్‌లో చేరండి")], NAME)).toBe("Re: మా నెట్‌వర్క్‌లో చేరండి");
});

it("goes on in the thread they answered last, and not in a pasted reply or a draft", () => {
  const two = [said("out", 1, "Old topic"), said("out", 2, "New topic"), said("in", 3, `Re: [TEST: ${NAME}] Old topic`)];
  expect(threadSubject(two, NAME)).toBe("Re: Old topic");
  expect(threadSubject([said("out", 1, "Join us"), said("in", 2, "Pasted reply", null)], NAME)).toBe("Re: Join us");
  expect(threadSubject([{ ...said("out", 1, "Only a draft"), sent_at: null }], NAME)).toBeNull();
});

it("links every email before it in the same thread, and nothing to a first email", () => {
  const before = [said("out", 1, "Join us"), said("out", 2, "Another campaign"), said("in", 3, `Re: [TEST: ${NAME}] Join us`)];
  expect(threadIds({ subject: "Re: Join us", sent_at: "2026-12-30T05:00:00Z" }, before, NAME)).toEqual(["<1@x>", "<3@x>"]);
  expect(threadIds({ subject: "Join us", sent_at: "2026-12-30T05:00:00Z" }, before, NAME)).toEqual([]);
});
