import type { Reward } from "@testabc/shared";

const NAMES: Record<Reward["kind"], string> = {
  joining_kit: "a free joining kit", training: "training", faster_payment: "faster payment for finished work", referral_bonus: "a bonus for every engineer who joins through them",
};

/** The offer for a prompt. The price of the kit is left out, so that no text can name it. */
export const offerText = (rewards: Reward[], kitItems: string[]): string => rewards.map(({ kind, amount }) => {
  if (kind === "joining_kit") return `${NAMES[kind]}${kitItems.length > 0 ? ` with ${kitItems.join(", ")}` : ""}`;
  return `${NAMES[kind]}${amount > 0 ? ` worth Rs ${amount}` : ""}`;
}).join("; ");

/** What every text of a campaign must follow. Code checks it afterwards. */
export const TEXT_RULES = `Write to one solar business or engineer, as one professional to another: polite, warm and direct, in plain words.
Our program adds the greeting with the name, the link to the page, the sign-off, where we found them, and how to opt out. So write only the text between them:
no greeting, no name of the business, no gap such as [name] or {{name}}, no link, no sign-off.
Joining is free. Keep the facts of the offer as they are given, but put them in natural sentences, with things such as a cap or a bag in small letters. Name no amount of money except one that is given in the offer.
Never say or hint what the joining kit costs or is worth.
Never promise work, projects, income or a number of jobs. No fake urgency. No tie with the government. Never mention a score or a check.
Do not claim to know something about the business that is not given.`;
