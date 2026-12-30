import { type Extra, kitCost, type Reward } from "@testabc/shared";
import { readKit } from "../../kit/service/kit.service";

/** The offer of a segment. The kit is in every one, at the price it has now, and no caller can give another price. */
export async function offerWith(extras: Extra[]): Promise<Reward[]> {
  const kit = await readKit();
  const rewards: Reward[] = [...(kit.items.length > 0 ? [{ kind: "joining_kit" as const, amount: kitCost(kit) }] : []), ...extras];
  // The database refuses an empty offer. Training that costs nothing is the smallest one.
  return rewards.length > 0 ? rewards : [{ kind: "training", amount: 0 }];
}

export const extrasOf = (rewards: Reward[]): Extra[] =>
  rewards.flatMap(({ kind, amount }) => (kind === "joining_kit" ? [] : [{ kind, amount }]));
