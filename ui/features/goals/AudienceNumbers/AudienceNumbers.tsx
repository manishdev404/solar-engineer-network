import { type Audience, AUDIENCE_CLASSES, AUDIENCE_LABELS, type AudienceClass } from "@testabc/shared";
import { Numbers } from "@/components/Numbers/Numbers";

export type Box = AudienceClass | "total";

/** How a group of companies divides. Every company is in exactly one box, so they add up to the total. */
export function AudienceNumbers({ audience: { total, classes }, chosenLabel, open, onOpen }: {
  audience: Audience; chosenLabel: string; open: Box | null; onOpen: (box: Box) => void;
}) {
  const others = AUDIENCE_CLASSES.filter((one) => one !== "chosen" && (one === "partner" || classes[one] > 0));
  const button = (key: Box) => ({ key, pressed: open === key, onPress: () => onOpen(key) });
  return (
    <Numbers items={[
      { ...button("chosen"), label: chosenLabel, value: classes.chosen, main: true }, { ...button("total"), label: "Companies in all", value: total },
      ...others.map((one) => ({ ...button(one), label: AUDIENCE_LABELS[one], value: classes[one] })),
    ]} />
  );
}
