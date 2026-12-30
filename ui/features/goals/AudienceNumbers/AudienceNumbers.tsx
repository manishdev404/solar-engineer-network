import { type Audience, AUDIENCE_CLASSES, AUDIENCE_LABELS } from "@testabc/shared";
import { Numbers } from "@/components/Numbers/Numbers";

/** How a group of companies divides. Every company is in exactly one box, so they add up to the total. */
export function AudienceNumbers({ audience: { total, classes }, chosenLabel }: { audience: Audience; chosenLabel: string }) {
  const others = AUDIENCE_CLASSES.filter((one) => one !== "chosen" && (one === "partner" || classes[one] > 0));
  return (
    <Numbers items={[
      { key: "chosen", label: chosenLabel, value: classes.chosen, main: true }, { key: "total", label: "Companies in all", value: total },
      ...others.map((one) => ({ key: one, label: AUDIENCE_LABELS[one], value: classes[one] })),
    ]} />
  );
}
