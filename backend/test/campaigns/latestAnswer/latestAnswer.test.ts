import { expect, it } from "vitest";
import { latestAnswer } from "../../../src/modules/campaigns/latestAnswer/latestAnswer";

const said = (response: string | null, hour = 0) => ({ response, responded_at: hour ? `2026-12-30T0${hour}:00:00Z` : null });
const APPROVED = "2026-12-30T04:00:00Z";

it("shows a reply that came before the campaign had noted it", () => expect(latestAnswer(said(null), said("interested", 5), APPROVED)).toBe("interested"));
it("takes the newest reply, also when they change their mind", () => expect(latestAnswer(said("interested", 5), said("not_interested", 6), APPROVED)).toBe("not_interested"));
it("keeps what a person wrote down after the last email", () => expect(latestAnswer(said("not_interested", 7), said("interested", 5), APPROVED)).toBe("not_interested"));
it("does not count an answer to an earlier campaign", () => expect(latestAnswer(said(null), said("interested", 3), APPROVED)).toBeNull());
it("keeps the note while a new reply is not read yet", () => expect(latestAnswer(said("question", 5), said(null, 6), APPROVED)).toBe("question"));
